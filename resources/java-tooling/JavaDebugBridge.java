import com.sun.jdi.AbsentInformationException;
import com.sun.jdi.Bootstrap;
import com.sun.jdi.ArrayReference;
import com.sun.jdi.Location;
import com.sun.jdi.ObjectReference;
import com.sun.jdi.PrimitiveValue;
import com.sun.jdi.ReferenceType;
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
import com.sun.jdi.event.EventSet;
import com.sun.jdi.event.StepEvent;
import com.sun.jdi.event.VMDeathEvent;
import com.sun.jdi.event.VMDisconnectEvent;
import com.sun.jdi.request.BreakpointRequest;
import com.sun.jdi.request.ClassPrepareRequest;
import com.sun.jdi.request.EventRequest;
import com.sun.jdi.request.StepRequest;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.util.ArrayList;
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
  private final List<StepRequest> stepRequests = new ArrayList<>();
  private final Map<String, Set<Integer>> breakpoints = new LinkedHashMap<>();
  private final PrintWriter out;
  private EventSet suspendedEvents;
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
      }
    }
  }

  private void handleEvents(EventSet events) {
    boolean resume = true;
    for (Event event : events) {
      if (event instanceof BreakpointEvent breakpoint) {
        resume = false;
        suspendedEvents = events;
        emitLocation("BREAKPOINT", breakpoint.thread(), breakpoint.location());
      } else if (event instanceof StepEvent step) {
        resume = false;
        suspendedEvents = events;
        emitLocation("STEP", step.thread(), step.location());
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
          case "RESUME":
            resume();
            reply(id, "OK");
            break;
          case "STEP":
            step(id, parts[2], Long.parseLong(parts[3]));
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
        for (Location location : type.locationsOfLine(line)) {
          BreakpointRequest request = vm.eventRequestManager().createBreakpointRequest(location);
          request.setSuspendPolicy(EventRequest.SUSPEND_ALL);
          request.enable();
          breakpointRequests.add(request);
        }
      } catch (AbsentInformationException ignored) {
        // Classes compiled without source lines cannot host a line breakpoint.
      }
    }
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

  private void threads(String id) {
    List<String> rows = new ArrayList<>();
    for (ThreadReference thread : vm.allThreads()) {
      rows.add(
          Long.toString(thread.uniqueID())
              + ":"
              + escape(thread.name())
              + ":"
              + (thread.isSuspended() ? "1" : "0"));
    }
    reply(id, "THREADS", String.join(",", rows));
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
      }
    } catch (AbsentInformationException error) {
      // No local variable table; an empty list is more useful than failing the frame.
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
