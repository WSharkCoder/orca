# Orca code intelligence demo

Maven + Spring Boot demo used by `tests/e2e/editor/code-intelligence-maven-demo.spec.ts`.

The Java sources are compiled by Maven. The Kotlin and Groovy files are source-only
fixtures for Orca's indexer; this module does not configure Kotlin/Groovy compilers.

Run:

```bash
mvn -DskipTests package
```
