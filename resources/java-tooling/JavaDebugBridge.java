import com.sun.jdi.AbsentInformationException;
import com.sun.jdi.Bootstrap;
import com.sun.jdi.ArrayReference;
import com.sun.jdi.BooleanValue;
import com.sun.jdi.ByteValue;
import com.sun.jdi.CharValue;
import com.sun.jdi.ClassNotLoadedException;
import com.sun.jdi.ClassType;
import com.sun.jdi.DoubleValue;
import com.sun.jdi.Field;
import com.sun.jdi.FloatValue;
import com.sun.jdi.IntegerValue;
import com.sun.jdi.InterfaceType;
import com.sun.jdi.InvalidTypeException;
import com.sun.jdi.InvocationException;
import com.sun.jdi.Location;
import com.sun.jdi.LongValue;
import com.sun.jdi.Method;
import com.sun.jdi.ObjectReference;
import com.sun.jdi.PrimitiveValue;
import com.sun.jdi.ReferenceType;
import com.sun.jdi.ShortValue;
import com.sun.jdi.StackFrame;
import com.sun.jdi.StringReference;
import com.sun.jdi.ThreadReference;
import com.sun.jdi.Value;
import com.sun.jdi.VirtualMachine;
import com.sun.jdi.VMDisconnectedException;
import com.sun.jdi.connect.AttachingConnector;
import com.sun.jdi.connect.Connector;
import com.sun.jdi.event.BreakpointEvent;
import com.sun.jdi.event.ClassPrepareEvent;
import com.sun.jdi.event.Event;
import com.sun.jdi.event.EventQueue;
import com.sun.jdi.event.ExceptionEvent;
import com.sun.jdi.event.MethodEntryEvent;
import com.sun.jdi.event.EventSet;
import com.sun.jdi.event.StepEvent;
import com.sun.jdi.event.VMDeathEvent;
import com.sun.jdi.event.VMDisconnectEvent;
import com.sun.jdi.request.BreakpointRequest;
import com.sun.jdi.request.ClassPrepareRequest;
import com.sun.jdi.request.EventRequest;
import com.sun.jdi.request.ExceptionRequest;
import com.sun.jdi.request.MethodEntryRequest;
import com.sun.jdi.request.StepRequest;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Line protocol bridge between Orca's main process and a JDWP target. Keeping JDI in the JDK
 * avoids shipping a Java language server just to set breakpoints and inspect frames.
 */
public final class JavaDebugBridge {
  private final VirtualMachine vm;
  private final Object lock = new Object();
  private final List<BreakpointRequest> breakpointRequests = new ArrayList<>();
  private final List<MethodEntryRequest> methodEntryRequests = new ArrayList<>();
  private final List<StepRequest> stepRequests = new ArrayList<>();
  private final Set<String> methodBreakpoints = new HashSet<>();
  private ExceptionRequest exceptionRequest;
  private final Map<String, Set<Integer>> breakpoints = new LinkedHashMap<>();
  private final PrintWriter out;
  private EventSet suspendedEvents;
  private boolean muted = false;
  private volatile boolean running = true;

  private JavaDebugBridge(VirtualMachine vm) {
    this.vm = vm;
    this.out = new PrintWriter(System.out, true);
  }

  public static void main(String[] args) {
    if (args.length < 2) {
      System.err.println("Usage: JavaDebugBridge <host> <port>");
      System.exit(2);
    }
    try {
      VirtualMachine vm = attachWithRetry(args[0], Integer.parseInt(args[1]));
      new JavaDebugBridge(vm).run();
    } catch (Throwable error) {
      error.printStackTrace(System.err);
      System.exit(1);
    }
  }

  private static VirtualMachine attachWithRetry(String host, int port) throws Exception {
    long deadline = System.currentTimeMillis() + 90_000;
    Exception last = null;
    while (System.currentTimeMillis() < deadline) {
      try {
        return attach(host, port);
      } catch (Exception error) {
        last = error;
        Thread.sleep(250);
      }
    }
    throw last == null ? new IllegalStateException("JDWP target did not start") : last;
  }

  private static VirtualMachine attach(String host, int port) throws Exception {
    AttachingConnector connector = null;
    for (AttachingConnector candidate : Bootstrap.virtualMachineManager().attachingConnectors()) {
      if ("com.sun.jdi.SocketAttach".equals(candidate.name())) {
        connector = candidate;
        break;
      }
    }
    if (connector == null) {
      throw new IllegalStateException("No JDWP socket connector in this JDK");
    }
    Map<String, Connector.Argument> arguments = connector.defaultArguments();
    arguments.get("hostname").setValue(host);
    arguments.get("port").setValue(Integer.toString(port));
    arguments.get("timeout").setValue("5000");
    return connector.attach(arguments);
  }

  private void run() throws Exception {
    EventQueue queue = vm.eventQueue();
    ClassPrepareRequest prepare = vm.eventRequestManager().createClassPrepareRequest();
    prepare.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
    prepare.enable();

    Thread events = new Thread(() -> eventLoop(queue), "orca-jdi-events");
    events.setDaemon(true);
    events.start();

    BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
    String line;
    while ((line = reader.readLine()) != null) {
      if (!handleCommand(line)) {
        break;
      }
    }
    synchronized (lock) {
      running = false;
      try {
        vm.dispose();
      } catch (Throwable ignored) {
        // Target already gone.
      }
    }
  }

  private void eventLoop(EventQueue queue) {
    while (running) {
      try {
        EventSet events = queue.remove(200);
        if (events == null) {
          continue;
        }
        synchronized (lock) {
          handleEvents(events);
        }
      } catch (InterruptedException error) {
        return;
      } catch (VMDisconnectedException error) {
        emit("EVENT", "DISCONNECTED");
        running = false;
        return;
      } catch (Throwable error) {
        error.printStackTrace(System.err);
      }
    }
  }

  private void handleEvents(EventSet events) {
    boolean resume = true;
    boolean stopped = false;
    for (Event event : events) {
      if (event instanceof BreakpointEvent breakpoint) {
        resume = false;
        suspendedEvents = events;
        if (!stopped) {
          emitLocation("BREAKPOINT", breakpoint.thread(), breakpoint.location());
          stopped = true;
        }
      } else if (event instanceof StepEvent step) {
        resume = false;
        suspendedEvents = events;
        if (!stopped) {
          emitLocation("STEP", step.thread(), step.location());
          stopped = true;
        }
      } else if (event instanceof MethodEntryEvent entry) {
        Location location = entry.location();
        if (matchesMethodBreakpoint(
            location.declaringType().name(), entry.method().name())) {
          resume = false;
          suspendedEvents = events;
          if (!stopped) {
            emitLocation("METHOD", entry.thread(), location);
            stopped = true;
          }
        }
      } else if (event instanceof ExceptionEvent exception) {
        resume = false;
        suspendedEvents = events;
        if (!stopped) {
          emitLocation("EXCEPTION", exception.thread(), exception.location());
          stopped = true;
        }
      } else if (event instanceof ClassPrepareEvent prepared) {
        applyBreakpoints(prepared.referenceType());
      } else if (event instanceof VMDeathEvent || event instanceof VMDisconnectEvent) {
        emit("EVENT", "DISCONNECTED");
        running = false;
        return;
      }
    }
    if (resume) {
      events.resume();
    }
  }

  private void emitLocation(String kind, ThreadReference thread, Location location) {
    String source = sourceName(location);
    String type = location.declaringType().name();
    String method = location.method().name();
    emit(
        "EVENT",
        kind,
        Long.toString(thread.uniqueID()),
        source,
        Integer.toString(location.lineNumber()),
        type,
        method);
  }

  private boolean handleCommand(String line) {
    String[] parts = line.split("\t", -1);
    if (parts.length < 2) {
      return true;
    }
    String id = parts[0];
    String command = parts[1];
    try {
      synchronized (lock) {
        switch (command) {
          case "SET_BREAKPOINTS":
            setBreakpoints(parts.length > 2 ? parts[2] : "");
            reply(id, "OK");
            break;
          case "SET_METHOD_BREAKPOINTS":
            setMethodBreakpoints(parts.length > 2 ? parts[2] : "");
            reply(id, "OK");
            break;
          case "SET_EXCEPTION_BREAKPOINTS":
            setExceptionBreakpoints(parts.length > 2 ? parts[2] : "");
            reply(id, "OK");
            break;
          case "RESUME":
            resume();
            reply(id, "OK");
            break;
          case "STEP":
            step(id, parts[2], Long.parseLong(parts[3]));
            break;
          case "PAUSE":
            pause(id);
            break;
          case "MUTE_BREAKPOINTS":
            muteBreakpoints(id, Boolean.parseBoolean(parts[2]));
            break;
          case "DROP_FRAME":
            dropFrame(id, Long.parseLong(parts[2]), Integer.parseInt(parts[3]));
            break;
          case "EVALUATE":
            evaluate(id, Long.parseLong(parts[2]), Integer.parseInt(parts[3]), parts[4]);
            break;
          case "REDEFINE":
            redefine(id, parts[2]);
            break;
          case "THREADS":
            threads(id);
            break;
          case "FRAMES":
            frames(id, Long.parseLong(parts[2]));
            break;
          case "VARIABLES":
            variables(id, Long.parseLong(parts[2]), Integer.parseInt(parts[3]));
            break;
          case "DISCONNECT":
            running = false;
            vm.dispose();
            reply(id, "OK");
            return false;
          default:
            replyError(id, "Unknown command " + command);
        }
      }
    } catch (Throwable error) {
      replyError(id, error.getMessage() == null ? error.toString() : error.getMessage());
    }
    return true;
  }

  private void setBreakpoints(String encoded) {
    for (BreakpointRequest request : breakpointRequests) {
      vm.eventRequestManager().deleteEventRequest(request);
    }
    breakpointRequests.clear();
    breakpoints.clear();
    if (!encoded.isEmpty()) {
      for (String entry : encoded.split(",")) {
        int separator = entry.lastIndexOf(':');
        if (separator <= 0) {
          continue;
        }
        String source = entry.substring(0, separator);
        try {
          int line = Integer.parseInt(entry.substring(separator + 1));
          breakpoints.computeIfAbsent(source, ignored -> new HashSet<>()).add(line);
        } catch (NumberFormatException ignored) {
          // Ignore malformed entries instead of failing the whole breakpoint set.
        }
      }
    }
    for (ReferenceType type : vm.allClasses()) {
      applyBreakpoints(type);
    }
  }

  private void applyBreakpoints(ReferenceType type) {
    if (breakpoints.isEmpty()) {
      return;
    }
    String source;
    try {
      source = type.sourceName();
    } catch (AbsentInformationException error) {
      return;
    }
    Set<Integer> lines = breakpoints.get(source);
    if (lines == null) {
      return;
    }
    for (Integer line : lines) {
      try {
        List<Location> locations = type.locationsOfLine(line);
        if (locations.isEmpty()) {
          locations = nearestExecutableLocations(type, line);
        }
        for (Location location : locations) {
          BreakpointRequest request = vm.eventRequestManager().createBreakpointRequest(location);
          request.setSuspendPolicy(EventRequest.SUSPEND_ALL);
          if (!muted) {
            request.enable();
          }
          breakpointRequests.add(request);
        }
      } catch (AbsentInformationException ignored) {
        // Classes compiled without source lines cannot host a line breakpoint.
      }
    }
  }

  private List<Location> nearestExecutableLocations(ReferenceType type, int requested)
      throws AbsentInformationException {
    Location nearest = null;
    int bestDistance = Integer.MAX_VALUE;
    for (Location location : type.allLineLocations()) {
      int line = location.lineNumber();
      if (line < 1) {
        continue;
      }
      int distance = Math.abs(line - requested);
      if (distance < bestDistance || (distance == bestDistance && line >= requested)) {
        nearest = location;
        bestDistance = distance;
      }
    }
    if (nearest == null || bestDistance > 5) {
      return List.of();
    }
    return type.locationsOfLine(nearest.lineNumber());
  }

  private void resume() {
    if (suspendedEvents != null) {
      suspendedEvents.resume();
      suspendedEvents = null;
    } else {
      vm.resume();
    }
  }

  private void step(String id, String kind, long threadId) {
    ThreadReference thread = findThread(threadId);
    if (thread == null) {
      replyError(id, "Unknown thread");
      return;
    }
    for (StepRequest request : stepRequests) {
      vm.eventRequestManager().deleteEventRequest(request);
    }
    stepRequests.clear();
    int depth =
        switch (kind) {
          case "INTO" -> StepRequest.STEP_INTO;
          case "OUT" -> StepRequest.STEP_OUT;
          default -> StepRequest.STEP_OVER;
        };
    StepRequest request =
        vm.eventRequestManager().createStepRequest(thread, StepRequest.STEP_LINE, depth);
    request.setSuspendPolicy(EventRequest.SUSPEND_ALL);
    request.addCountFilter(1);
    request.enable();
    stepRequests.add(request);
    resume();
    reply(id, "OK");
  }

  private void pause(String id) {
    vm.suspend();
    ThreadReference chosen = null;
    for (ThreadReference thread : vm.allThreads()) {
      try {
        if (!thread.frames().isEmpty()
            && !thread.name().startsWith("Reference Handler")
            && !thread.name().startsWith("Finalizer")
            && !thread.name().startsWith("Signal Dispatcher")) {
          chosen = thread;
          break;
        }
      } catch (Throwable ignored) {
        // Threads that exit while enumerating are not candidates.
      }
    }
    if (chosen != null) {
      try {
        emitLocation("PAUSE", chosen, chosen.frames().get(0).location());
      } catch (Throwable ignored) {
        emit("EVENT", "PAUSED");
      }
    } else {
      emit("EVENT", "PAUSED");
    }
    reply(id, "OK");
  }

  private void muteBreakpoints(String id, boolean value) {
    muted = value;
    for (BreakpointRequest request : breakpointRequests) {
      request.setEnabled(!muted);
    }
    for (MethodEntryRequest request : methodEntryRequests) {
      request.setEnabled(!muted);
    }
    if (exceptionRequest != null) {
      exceptionRequest.setEnabled(!muted);
    }
    reply(id, muted ? "MUTED" : "UNMUTED");
  }

  private void setMethodBreakpoints(String encoded) {
    for (MethodEntryRequest request : methodEntryRequests) {
      vm.eventRequestManager().deleteEventRequest(request);
    }
    methodEntryRequests.clear();
    methodBreakpoints.clear();
    Set<String> classes = new HashSet<>();
    if (encoded != null && !encoded.isEmpty()) {
      for (String entry : encoded.split(",")) {
        int separator = entry.lastIndexOf(':');
        if (separator <= 0 || separator == entry.length() - 1) {
          continue;
        }
        String className = entry.substring(0, separator);
        String methodName = entry.substring(separator + 1);
        methodBreakpoints.add(className + "#" + methodName);
        classes.add(className);
      }
    }
    for (String className : classes) {
      MethodEntryRequest request = vm.eventRequestManager().createMethodEntryRequest();
      request.addClassFilter("*" + simpleClassName(className));
      request.setSuspendPolicy(EventRequest.SUSPEND_ALL);
      if (!muted) {
        request.enable();
      }
      methodEntryRequests.add(request);
    }
  }

  private boolean matchesMethodBreakpoint(String typeName, String methodName) {
    for (String entry : methodBreakpoints) {
      int separator = entry.lastIndexOf('#');
      if (separator <= 0) {
        continue;
      }
      String className = entry.substring(0, separator);
      if (!entry.substring(separator + 1).equals(methodName)) {
        continue;
      }
      String normalizedType = typeName.replace('$', '.');
      if (normalizedType.equals(className) || normalizedType.endsWith("." + className)) {
        return true;
      }
    }
    return false;
  }

  private String simpleClassName(String className) {
    int separator = className.lastIndexOf('.');
    return separator == -1 ? className : className.substring(separator + 1);
  }

  private void setExceptionBreakpoints(String encoded) {
    if (exceptionRequest != null) {
      vm.eventRequestManager().deleteEventRequest(exceptionRequest);
      exceptionRequest = null;
    }
    if (encoded == null || encoded.isEmpty()) {
      return;
    }
    String[] flags = encoded.split(":");
    boolean caught = flags.length > 0 && "1".equals(flags[0]);
    boolean uncaught = flags.length > 1 && "1".equals(flags[1]);
    if (!caught && !uncaught) {
      return;
    }
    exceptionRequest = vm.eventRequestManager().createExceptionRequest(null, caught, uncaught);
    exceptionRequest.setSuspendPolicy(EventRequest.SUSPEND_ALL);
    if (!muted) {
      exceptionRequest.enable();
    }
  }

  private void dropFrame(String id, long threadId, int frameIndex) throws Exception {
    ThreadReference thread = findThread(threadId);
    if (thread == null) {
      replyError(id, "Unknown thread");
      return;
    }
    List<StackFrame> frames = thread.frames();
    if (frameIndex <= 0 || frameIndex >= frames.size()) {
      replyError(id, "Select a caller frame to drop down to");
      return;
    }
    thread.popFrames(frames.get(frameIndex));
    Location location = thread.frames().get(0).location();
    emitLocation("FRAME", thread, location);
    reply(id, "OK");
  }

  private void evaluate(String id, long threadId, int frameIndex, String encoded) throws Exception {
    ThreadReference thread = findThread(threadId);
    if (thread == null) {
      replyError(id, "Unknown thread");
      return;
    }
    List<StackFrame> frames = thread.frames();
    if (frameIndex < 0 || frameIndex >= frames.size()) {
      replyError(id, "Unknown frame");
      return;
    }
    String expression = new String(Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8);
    if (expression.trim().isEmpty()) {
      replyError(id, "Expression is empty");
      return;
    }
    List<BreakpointRequest> breakpointsBeforeEvaluation = new ArrayList<>(breakpointRequests);
    List<StepRequest> stepsBeforeEvaluation = new ArrayList<>(stepRequests);
    boolean restore = !muted;
    if (restore) {
      for (BreakpointRequest request : breakpointRequests) {
        request.setEnabled(false);
      }
    }
    for (StepRequest request : stepRequests) {
      request.setEnabled(false);
    }
    try {
      Value value = new ExpressionEvaluator(vm, thread, frames.get(frameIndex), expression).evaluate();
      reply(
          id,
          "EVALUATED",
          escape(value == null ? "null" : value.type().name()) + "\t" + escape(format(value)));
    } finally {
      if (restore) {
        for (BreakpointRequest request : breakpointsBeforeEvaluation) {
          request.setEnabled(true);
        }
      }
      for (StepRequest request : stepsBeforeEvaluation) {
        request.setEnabled(true);
      }
    }
  }

  private void redefine(String id, String payload) {
    int applied = 0;
    int failed = 0;
    if (payload != null && !payload.isEmpty()) {
      for (String entry : payload.split(",")) {
        int separator = entry.indexOf(':');
        if (separator <= 0) {
          continue;
        }
        String name = entry.substring(0, separator);
        byte[] bytecode;
        try {
          bytecode = Base64.getDecoder().decode(entry.substring(separator + 1));
        } catch (IllegalArgumentException error) {
          failed++;
          continue;
        }
        List<ReferenceType> types = vm.classesByName(name);
        boolean classApplied = false;
        for (ReferenceType type : types) {
          try {
            Map<ReferenceType, byte[]> definitions = new LinkedHashMap<>();
            definitions.put(type, bytecode);
            vm.redefineClasses(definitions);
            applied++;
            classApplied = true;
            break;
          } catch (Throwable error) {
            // Structural changes cannot be hot-swapped; try other class loaders.
          }
        }
        if (!classApplied) {
          failed++;
        }
      }
    }
    reply(id, "REDEFINED", applied + ":" + failed);
  }

  private void threads(String id) {
    List<String> rows = new ArrayList<>();
    for (ThreadReference thread : vm.allThreads()) {
      rows.add(
          Long.toString(thread.uniqueID())
              + ":"
              + escape(thread.name())
              + ":"
              + (thread.isSuspended() ? "1" : "0")
              + ":"
              + threadStatus(thread)
              + ":"
              + escape(threadGroupName(thread)));
    }
    reply(id, "THREADS", String.join(",", rows));
  }

  private static String threadStatus(ThreadReference thread) {
    switch (thread.status()) {
      case ThreadReference.THREAD_STATUS_MONITOR:
        return "MONITOR";
      case ThreadReference.THREAD_STATUS_NOT_STARTED:
        return "NOT_STARTED";
      case ThreadReference.THREAD_STATUS_RUNNING:
        return "RUNNING";
      case ThreadReference.THREAD_STATUS_SLEEPING:
        return "SLEEPING";
      case ThreadReference.THREAD_STATUS_WAIT:
        return "WAIT";
      case ThreadReference.THREAD_STATUS_ZOMBIE:
        return "ZOMBIE";
      default:
        return "UNKNOWN";
    }
  }

  private static String threadGroupName(ThreadReference thread) {
    try {
      return thread.threadGroup().name();
    } catch (Exception error) {
      return "";
    }
  }

  private void frames(String id, long threadId) throws Exception {
    ThreadReference thread = findThread(threadId);
    if (thread == null) {
      replyError(id, "Unknown thread");
      return;
    }
    List<String> rows = new ArrayList<>();
    int index = 0;
    for (StackFrame frame : thread.frames()) {
      Location location = frame.location();
      rows.add(
          index
              + ":"
              + escape(location.declaringType().name())
              + ":"
              + escape(location.method().name())
              + ":"
              + escape(sourceName(location))
              + ":"
              + location.lineNumber());
      index++;
    }
    reply(id, "FRAMES", String.join(",", rows));
  }

  private void variables(String id, long threadId, int frameIndex) throws Exception {
    ThreadReference thread = findThread(threadId);
    if (thread == null) {
      replyError(id, "Unknown thread");
      return;
    }
    List<StackFrame> frames = thread.frames();
    if (frameIndex < 0 || frameIndex >= frames.size()) {
      replyError(id, "Unknown frame");
      return;
    }
    StackFrame frame = frames.get(frameIndex);
    List<String> rows = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    ObjectReference thisObject = frame.thisObject();
    if (thisObject != null) {
      rows.add(
          "this:"
              + escape(thisObject.referenceType().name())
              + ":"
              + escape(format(thisObject)));
      seen.add("this");
    }
    try {
      List<com.sun.jdi.LocalVariable> variables = frame.visibleVariables();
      Map<com.sun.jdi.LocalVariable, Value> values = frame.getValues(variables);
      for (com.sun.jdi.LocalVariable variable : variables) {
        rows.add(
            escape(variable.name())
                + ":"
                + escape(variable.typeName())
                + ":"
                + escape(format(values.get(variable))));
        seen.add(variable.name());
      }
    } catch (AbsentInformationException error) {
      // No local variable table; an empty list is more useful than failing the frame.
    }
    if (thisObject != null) {
      try {
        for (Field field : thisObject.referenceType().allFields()) {
          if (field.isStatic() || seen.contains(field.name())) {
            continue;
          }
          rows.add(
              escape(field.name())
                  + ":"
                  + escape(field.typeName())
                  + ":"
                  + escape(format(thisObject.getValue(field))));
        }
      } catch (Throwable ignored) {
        // A frame can be invalidated while its fields are being read.
      }
    }
    reply(id, "VARIABLES", String.join(",", rows));
  }

  private ThreadReference findThread(long threadId) {
    for (ThreadReference thread : vm.allThreads()) {
      if (thread.uniqueID() == threadId) {
        return thread;
      }
    }
    return null;
  }

  private String sourceName(Location location) {
    try {
      return location.sourceName();
    } catch (AbsentInformationException error) {
      String type = location.declaringType().name();
      int dot = type.lastIndexOf('.');
      return (dot == -1 ? type : type.substring(dot + 1)) + ".java";
    }
  }

  private String format(Value value) {
    if (value == null) {
      return "null";
    }
    if (value instanceof StringReference string) {
      return "\"" + string.value() + "\"";
    }
    if (value instanceof PrimitiveValue) {
      return value.toString();
    }
    if (value instanceof ArrayReference array) {
      return array.type().name() + "[" + array.length() + "]";
    }
    return value.type().name() + " @" + ((ObjectReference) value).uniqueID();
  }

  private void reply(String id, String command, String payload) {
    out.println(id + "\t" + command + "\t" + payload);
  }

  /**
   * A pragmatic JDI expression evaluator for the debugger window: literals, locals, fields,
   * static members, array access, method calls and primitive operators.
   */
  private final class ExpressionEvaluator {
    private final VirtualMachine vm = JavaDebugBridge.this.vm;
    private final ThreadReference thread;
    private final StackFrame frame;
    private final String text;
    private int position = 0;

    ExpressionEvaluator(
        VirtualMachine ignored, ThreadReference thread, StackFrame frame, String text) {
      this.thread = thread;
      this.frame = frame;
      this.text = text;
    }

    Value evaluate() {
      Ref value = parseOr();
      skipSpaces();
      if (position < text.length()) {
        throw new IllegalStateException("Unexpected '" + text.charAt(position) + "'");
      }
      return valueOf(value);
    }

    private Ref parseOr() {
      Ref left = parseAnd();
      while (match("||")) {
        Ref right = parseAnd();
        left = new Ref(vm.mirrorOf(booleanOf(left) || booleanOf(right)));
      }
      return left;
    }

    private Ref parseAnd() {
      Ref left = parseEquality();
      while (match("&&")) {
        Ref right = parseEquality();
        left = new Ref(vm.mirrorOf(booleanOf(left) && booleanOf(right)));
      }
      return left;
    }

    private Ref parseEquality() {
      Ref left = parseRelational();
      while (true) {
        if (match("==")) {
          left = new Ref(compare(left, parseRelational(), true));
        } else if (match("!=")) {
          left = new Ref(compare(left, parseRelational(), false));
        } else {
          return left;
        }
      }
    }

    private Ref parseRelational() {
      Ref left = parseAdditive();
      while (true) {
        String operator = null;
        if (match("<=")) {
          operator = "<=";
        } else if (match(">=")) {
          operator = ">=";
        } else if (match("<")) {
          operator = "<";
        } else if (match(">")) {
          operator = ">";
        }
        if (operator == null) {
          return left;
        }
        left = new Ref(relational(operator, left, parseAdditive()));
      }
    }

    private Ref parseAdditive() {
      Ref left = parseMultiplicative();
      while (true) {
        if (match("+")) {
          left = new Ref(arithmetic("+", left, parseMultiplicative()));
        } else if (match("-")) {
          left = new Ref(arithmetic("-", left, parseMultiplicative()));
        } else {
          return left;
        }
      }
    }

    private Ref parseMultiplicative() {
      Ref left = parseUnary();
      while (true) {
        if (match("*")) {
          left = new Ref(arithmetic("*", left, parseUnary()));
        } else if (match("/")) {
          left = new Ref(arithmetic("/", left, parseUnary()));
        } else if (match("%")) {
          left = new Ref(arithmetic("%", left, parseUnary()));
        } else {
          return left;
        }
      }
    }

    private Ref parseUnary() {
      if (match("!")) {
        return new Ref(vm.mirrorOf(!booleanOf(parseUnary())));
      }
      if (match("-")) {
        Value value = valueOf(parseUnary());
        Object number = primitive(value);
        if (number instanceof Double) {
          return new Ref(vm.mirrorOf(-((Double) number)));
        }
        if (number instanceof Float) {
          return new Ref(vm.mirrorOf(-((Float) number)));
        }
        if (number instanceof Long) {
          return new Ref(vm.mirrorOf(-((Long) number)));
        }
        if (number instanceof Number) {
          return new Ref(vm.mirrorOf(-((Number) number).intValue()));
        }
        throw new IllegalStateException("Unary - needs a number");
      }
      return parsePostfix();
    }

    private Ref parsePostfix() {
      Ref value = parsePrimary();
      while (true) {
        skipSpaces();
        if (match(".")) {
          String name = readIdentifier();
          if (value.value instanceof ArrayReference array && "length".equals(name)) {
            value = new Ref(vm.mirrorOf(array.length()));
            continue;
          }
          if (isCallStart()) {
            value = invoke(value, name, parseArguments());
          } else {
            value = readField(value, name);
          }
        } else if (match("[")) {
          Ref index = parseOr();
          skipSpaces();
          if (!match("]")) {
            throw new IllegalStateException("Expected ]");
          }
          ArrayReference array = asArray(valueOf(value));
          int at = intOf(valueOf(index));
          if (at < 0 || at >= array.length()) {
            throw new IllegalStateException("Array index out of bounds: " + at);
          }
          value = new Ref(array.getValue(at));
        } else {
          return value;
        }
      }
    }

    private Ref parsePrimary() {
      skipSpaces();
      if (match("(")) {
        Ref value = parseOr();
        skipSpaces();
        if (!match(")")) {
          throw new IllegalStateException("Expected )");
        }
        return value;
      }
      if (position < text.length() && text.charAt(position) == '"') {
        return new Ref(vm.mirrorOf(readString()));
      }
      if (position < text.length() && text.charAt(position) == '\'') {
        return new Ref(vm.mirrorOf(readChar()));
      }
      if (position < text.length() && Character.isDigit(text.charAt(position))) {
        return new Ref(readNumber());
      }
      if (Character.isJavaIdentifierStart(peek())) {
        String name = readIdentifier();
        if ("true".equals(name)) {
          return new Ref(vm.mirrorOf(true));
        }
        if ("false".equals(name)) {
          return new Ref(vm.mirrorOf(false));
        }
        if ("null".equals(name)) {
          return new Ref((Value) null);
        }
        if (isCallStart()) {
          return invoke(new Ref(frame.thisObject()), name, parseArguments());
        }
        return resolveName(name);
      }
      throw new IllegalStateException(
          position < text.length()
              ? "Unexpected '" + text.charAt(position) + "'"
              : "Unexpected end of expression");
    }

    private List<Ref> parseArguments() {
      skipSpaces();
      if (!match("(")) {
        throw new IllegalStateException("Expected (");
      }
      List<Ref> arguments = new ArrayList<>();
      skipSpaces();
      if (match(")")) {
        return arguments;
      }
      while (true) {
        arguments.add(parseOr());
        skipSpaces();
        if (match(")")) {
          return arguments;
        }
        if (!match(",")) {
          throw new IllegalStateException("Expected , or )");
        }
      }
    }

    private Ref resolveName(String name) {
      if ("this".equals(name)) {
        ObjectReference thisObject = frame.thisObject();
        if (thisObject == null) {
          throw new IllegalStateException("this is not available in a static frame");
        }
        return new Ref(thisObject);
      }
      try {
        for (com.sun.jdi.LocalVariable variable : frame.visibleVariables()) {
          if (variable.name().equals(name)) {
            return new Ref(frame.getValue(variable));
          }
        }
      } catch (AbsentInformationException ignored) {
        // Without a local variable table only fields and static members remain.
      }
      ObjectReference thisObject = frame.thisObject();
      if (thisObject != null) {
        Field field = findField(thisObject.referenceType(), name);
        if (field != null && !field.isStatic()) {
          return new Ref(thisObject.getValue(field));
        }
      }
      ReferenceType declaring = frame.location().declaringType();
      Field staticField = findField(declaring, name);
      if (staticField != null && staticField.isStatic()) {
        return new Ref(staticField.declaringType().getValue(staticField));
      }
      ReferenceType type = findClass(name);
      if (type != null) {
        return new Ref(type);
      }
      throw new IllegalStateException("Unknown name: " + name);
    }

    private Ref readField(Ref target, String name) {
      if (target.value instanceof ObjectReference object) {
        Field field = findField(object.referenceType(), name);
        if (field == null) {
          throw new IllegalStateException("Unknown field: " + name);
        }
        return new Ref(
            field.isStatic()
                ? field.declaringType().getValue(field)
                : object.getValue(field));
      }
      if (target.type != null) {
        Field field = findField(target.type, name);
        if (field == null || !field.isStatic()) {
          throw new IllegalStateException("Unknown static field: " + name);
        }
        return new Ref(field.declaringType().getValue(field));
      }
      throw new IllegalStateException("Cannot read field " + name + " from null");
    }

    private Ref invoke(Ref target, String name, List<Ref> arguments) {
      List<Value> values = new ArrayList<>();
      for (Ref argument : arguments) {
        values.add(valueOf(argument));
      }
      if (target.value instanceof ObjectReference object) {
        return new Ref(invokeInstance(object, name, values));
      }
      if (target.type instanceof ClassType type) {
        return new Ref(invokeStatic(type, name, values));
      }
      throw new IllegalStateException("Cannot call " + name + " on this value");
    }

    private Value invokeInstance(ObjectReference object, String name, List<Value> arguments) {
      List<Method> candidates = new ArrayList<>();
      for (Method method : allMethods(object.referenceType())) {
        if (method.name().equals(name)
            && !method.isStatic()
            && method.argumentTypeNames().size() == arguments.size()) {
          candidates.add(method);
        }
      }
      return invokeCandidates(
          candidates, (method) -> object.invokeMethod(
              thread, method, arguments, ObjectReference.INVOKE_SINGLE_THREADED), name);
    }

    private Value invokeStatic(ClassType type, String name, List<Value> arguments) {
      List<Method> candidates = new ArrayList<>();
      for (Method method : allMethods(type)) {
        if (method.name().equals(name)
            && method.isStatic()
            && method.argumentTypeNames().size() == arguments.size()) {
          candidates.add(method);
        }
      }
      return invokeCandidates(
          candidates,
          (method) -> type.invokeMethod(thread, method, arguments, ClassType.INVOKE_SINGLE_THREADED),
          name);
    }

    private Value invokeCandidates(
        List<Method> candidates, MethodInvoker invoker, String name) {
      if (candidates.isEmpty()) {
        throw new IllegalStateException("No matching method: " + name);
      }
      for (Method method : candidates) {
        try {
          return invoker.invoke(method);
        } catch (InvalidTypeException | ClassNotLoadedException error) {
          // Try the next overload with compatible parameter types.
        } catch (InvocationException error) {
          String type =
              error.exception() == null ? "Exception" : error.exception().referenceType().name();
          throw new IllegalStateException("Exception thrown: " + type);
        } catch (com.sun.jdi.IncompatibleThreadStateException error) {
          throw new IllegalStateException("The target thread is not suspended");
        } catch (RuntimeException error) {
          throw error;
        } catch (Exception error) {
          throw new IllegalStateException(
              error.getMessage() == null ? error.toString() : error.getMessage());
        }
      }
      throw new IllegalStateException("No matching overload for " + name);
    }

    private Value arithmetic(String operator, Ref left, Ref right) {
      Value leftValue = valueOf(left);
      Value rightValue = valueOf(right);
      Object a = primitive(leftValue);
      Object b = primitive(rightValue);
      if ("+".equals(operator) && (a instanceof String || b instanceof String)) {
        return vm.mirrorOf(stringOf(leftValue) + stringOf(rightValue));
      }
      Double doubleA = asDouble(a);
      Double doubleB = asDouble(b);
      if (doubleA == null || doubleB == null) {
        throw new IllegalStateException("Operator " + operator + " needs numbers");
      }
      boolean floating =
          a instanceof Double || a instanceof Float || b instanceof Double || b instanceof Float;
      boolean wide = a instanceof Long || b instanceof Long;
      double result = switch (operator) {
        case "-" -> doubleA - doubleB;
        case "*" -> doubleA * doubleB;
        case "/" -> doubleA / doubleB;
        case "%" -> doubleA % doubleB;
        default -> doubleA + doubleB;
      };
      if (floating) {
        return vm.mirrorOf(result);
      }
      if (wide) {
        long longA = doubleA.longValue();
        long longB = doubleB.longValue();
        long longResult = switch (operator) {
          case "-" -> longA - longB;
          case "*" -> longA * longB;
          case "/" -> longA / longB;
          case "%" -> longA % longB;
          default -> longA + longB;
        };
        return vm.mirrorOf(longResult);
      }
      int intA = doubleA.intValue();
      int intB = doubleB.intValue();
      int intResult = switch (operator) {
        case "-" -> intA - intB;
        case "*" -> intA * intB;
        case "/" -> intA / intB;
        case "%" -> intA % intB;
        default -> intA + intB;
      };
      return vm.mirrorOf(intResult);
    }

    private Value compare(Ref left, Ref right, boolean equal) {
      Value a = valueOf(left);
      Value b = valueOf(right);
      if (a == null || b == null) {
        return vm.mirrorOf((a == null && b == null) == equal);
      }
      Object primitiveA = primitive(a);
      Object primitiveB = primitive(b);
      boolean same;
      if (primitiveA instanceof Number && primitiveB instanceof Number) {
        same = ((Number) primitiveA).doubleValue() == ((Number) primitiveB).doubleValue();
      } else if (primitiveA instanceof Boolean || primitiveB instanceof Boolean) {
        same = primitiveA.equals(primitiveB);
      } else if (a instanceof StringReference leftString && b instanceof StringReference rightString) {
        same = leftString.value().equals(rightString.value());
      } else if (a instanceof ObjectReference leftObject && b instanceof ObjectReference rightObject) {
        same = leftObject.uniqueID() == rightObject.uniqueID();
      } else {
        same = primitiveA.equals(primitiveB);
      }
      return vm.mirrorOf(same == equal);
    }

    private Value relational(String operator, Ref left, Ref right) {
      Double a = asDouble(primitive(valueOf(left)));
      Double b = asDouble(primitive(valueOf(right)));
      if (a == null || b == null) {
        throw new IllegalStateException("Operator " + operator + " needs numbers");
      }
      return vm.mirrorOf(
          switch (operator) {
            case "<" -> a < b;
            case "<=" -> a <= b;
            case ">" -> a > b;
            default -> a >= b;
          });
    }

    private boolean booleanOf(Ref value) {
      Value raw = valueOf(value);
      if (raw instanceof BooleanValue booleanValue) {
        return booleanValue.value();
      }
      throw new IllegalStateException("Expected a boolean");
    }

    private int intOf(Value value) {
      if (value instanceof IntegerValue integer) {
        return integer.value();
      }
      throw new IllegalStateException("Expected an int");
    }

    private Object primitive(Value value) {
      if (value instanceof BooleanValue booleanValue) {
        return booleanValue.value();
      }
      if (value instanceof ByteValue byteValue) {
        return byteValue.value();
      }
      if (value instanceof CharValue charValue) {
        return charValue.value();
      }
      if (value instanceof ShortValue shortValue) {
        return shortValue.value();
      }
      if (value instanceof IntegerValue integerValue) {
        return integerValue.value();
      }
      if (value instanceof LongValue longValue) {
        return longValue.value();
      }
      if (value instanceof FloatValue floatValue) {
        return floatValue.value();
      }
      if (value instanceof DoubleValue doubleValue) {
        return doubleValue.value();
      }
      if (value instanceof StringReference string) {
        return string.value();
      }
      return value;
    }

    private Double asDouble(Object value) {
      if (value instanceof Character character) {
        return (double) character;
      }
      return value instanceof Number number ? number.doubleValue() : null;
    }

    private String stringOf(Value value) {
      if (value == null) {
        return "null";
      }
      Object primitive = primitive(value);
      if (primitive instanceof String || primitive instanceof Number
          || primitive instanceof Boolean || primitive instanceof Character) {
        return String.valueOf(primitive);
      }
      if (value instanceof ObjectReference object) {
        try {
          for (Method method : allMethods(object.referenceType())) {
            if ("toString".equals(method.name()) && method.argumentTypeNames().isEmpty()) {
              Value result = object.invokeMethod(
                  thread, method, List.of(), ObjectReference.INVOKE_SINGLE_THREADED);
              return result instanceof StringReference text ? text.value() : format(result);
            }
          }
        } catch (Throwable ignored) {
          // Falling back to the standard object label keeps evaluation useful.
        }
      }
      return format(value);
    }

    private Value valueOf(Ref ref) {
      if (ref.type != null) {
        throw new IllegalStateException("A type cannot be used as a value");
      }
      return ref.value;
    }

    private ArrayReference asArray(Value value) {
      if (value instanceof ArrayReference array) {
        return array;
      }
      throw new IllegalStateException("Expected an array");
    }

    private Field findField(ReferenceType type, String name) {
      for (Field field : type.allFields()) {
        if (field.name().equals(name)) {
          return field;
        }
      }
      return null;
    }

    private List<Method> allMethods(ReferenceType type) {
      List<Method> methods = new ArrayList<>(type.methods());
      if (type instanceof ClassType classType && classType.superclass() != null) {
        methods.addAll(allMethods(classType.superclass()));
      }
      if (type instanceof ClassType classType) {
        for (InterfaceType interfaceType : classType.interfaces()) {
          methods.addAll(allMethods(interfaceType));
        }
      }
      if (type instanceof InterfaceType interfaceType) {
        for (InterfaceType parent : interfaceType.superinterfaces()) {
          methods.addAll(allMethods(parent));
        }
      }
      return methods;
    }

    private ReferenceType findClass(String simpleName) {
      ReferenceType candidate = null;
      for (ReferenceType type : vm.allClasses()) {
        String name = type.name();
        if (name.equals(simpleName) || name.endsWith("." + simpleName)) {
          if (!name.contains("$")) {
            return type;
          }
          if (candidate == null) {
            candidate = type;
          }
        }
      }
      return candidate;
    }

    private Value readNumber() {
      int start = position;
      while (position < text.length()
          && (Character.isLetterOrDigit(text.charAt(position))
              || text.charAt(position) == '.'
              || text.charAt(position) == '_')) {
        position++;
      }
      String token = text.substring(start, position).replace("_", "");
      try {
        char last = token.charAt(token.length() - 1);
        String core = token;
        if (last == 'l' || last == 'L') {
          return vm.mirrorOf(Long.parseLong(core.substring(0, core.length() - 1)));
        }
        if (last == 'd' || last == 'D') {
          return vm.mirrorOf(Double.parseDouble(core.substring(0, core.length() - 1)));
        }
        if (last == 'f' || last == 'F') {
          return vm.mirrorOf(Float.parseFloat(core.substring(0, core.length() - 1)));
        }
        if (core.contains(".") || core.contains("e") || core.contains("E")) {
          return vm.mirrorOf(Double.parseDouble(core));
        }
        long value = Long.parseLong(core);
        if (value >= Integer.MIN_VALUE && value <= Integer.MAX_VALUE) {
          return vm.mirrorOf((int) value);
        }
        return vm.mirrorOf(value);
      } catch (NumberFormatException error) {
        throw new IllegalStateException("Invalid number: " + token);
      }
    }

    private String readString() {
      position++;
      StringBuilder builder = new StringBuilder();
      while (position < text.length()) {
        char character = text.charAt(position++);
        if (character == '"') {
          return builder.toString();
        }
        if (character == '\\' && position < text.length()) {
          builder.append(unescapeChar(text.charAt(position++)));
        } else {
          builder.append(character);
        }
      }
      throw new IllegalStateException("Unterminated string literal");
    }

    private char readChar() {
      position++;
      if (position >= text.length()) {
        throw new IllegalStateException("Unterminated char literal");
      }
      char character = text.charAt(position++);
      if (character == '\\' && position < text.length()) {
        character = unescapeChar(text.charAt(position++));
      }
      if (position >= text.length() || text.charAt(position) != '\'') {
        throw new IllegalStateException("Unterminated char literal");
      }
      position++;
      return character;
    }

    private char unescapeChar(char escaped) {
      return switch (escaped) {
        case 'n' -> '\n';
        case 'r' -> '\r';
        case 't' -> '\t';
        case 'b' -> '\b';
        case 'f' -> '\f';
        case '0' -> '\0';
        default -> escaped;
      };
    }

    private String readIdentifier() {
      skipSpaces();
      if (position >= text.length() || !Character.isJavaIdentifierStart(text.charAt(position))) {
        throw new IllegalStateException("Expected an identifier");
      }
      int start = position;
      position++;
      while (position < text.length() && Character.isJavaIdentifierPart(text.charAt(position))) {
        position++;
      }
      return text.substring(start, position);
    }

    private boolean isCallStart() {
      skipSpaces();
      return position < text.length() && text.charAt(position) == '(';
    }

    private boolean match(String token) {
      skipSpaces();
      if (!text.startsWith(token, position)) {
        return false;
      }
      position += token.length();
      return true;
    }

    private char peek() {
      return position < text.length() ? text.charAt(position) : '\0';
    }

    private void skipSpaces() {
      while (position < text.length() && Character.isWhitespace(text.charAt(position))) {
        position++;
      }
    }

    private final class Ref {
      private final Value value;
      private final ReferenceType type;

      Ref(Value value) {
        this.value = value;
        this.type = null;
      }

      Ref(ReferenceType type) {
        this.value = null;
        this.type = type;
      }
    }

    private interface MethodInvoker {
      Value invoke(Method method) throws Exception;
    }
  }

  private void reply(String id, String command) {
    out.println(id + "\t" + command);
  }

  private void replyError(String id, String message) {
    out.println(id + "\tERROR\t" + escape(message));
  }

  private void emit(String... parts) {
    out.println("0\t" + String.join("\t", parts));
  }

  private static String escape(String value) {
    return value
        .replace("\\", "\\\\")
        .replace("\t", "\\t")
        .replace("\n", "\\n")
        .replace("\r", "\\r");
  }
}
