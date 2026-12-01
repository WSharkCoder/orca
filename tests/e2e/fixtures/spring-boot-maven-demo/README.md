# Orca code intelligence demo

Maven + Spring Boot demo used by `tests/e2e/editor/code-intelligence-maven-demo.spec.ts`.

The Java sources are compiled by Maven. The Kotlin and Groovy files are source-only
fixtures for Orca's indexer; this module does not configure Kotlin/Groovy compilers.

Orca's Java panel resolves the Maven classpath and caches dependency source jars, so F12
or Cmd+Click on a Spring annotation or class opens its dependency source file.

Build the WAR:

```bash
mvn -DskipTests package
```

## Run on a local Tomcat

Open this directory as a workspace and use the right-sidebar **Java** panel:

1. Set **Tomcat home** to a Tomcat 10.1+ installation (or export `CATALINA_HOME`).
2. Keep or change the context path (`/orca-code-intelligence-demo`) and HTTP/debug ports.
3. Click **Run on Tomcat**. Orca builds the WAR, prepares an isolated `CATALINA_BASE`,
   deploys it, and streams Tomcat output into the panel.

The WAR also deploys directly into an existing Tomcat:

```bash
cp target/orca-code-intelligence-demo-0.0.1-SNAPSHOT.war \
  "$CATALINA_HOME/webapps/orca-code-intelligence-demo.war"
"$CATALINA_HOME/bin/catalina.sh" run
```

## Debug

Open `OrderService.java`, click Monaco's gutter to add a breakpoint, then click
**Debug on Tomcat**. Orca starts the JVM with JDWP, attaches its JDI bridge, and exposes
Continue / Step Over / Step Into / Step Out plus threads, frames, and local variables.
Debugging needs a full JDK (`javac`) so the bridge can be compiled once.
