import type { JavaToolingApi } from '../../../../../shared/java-tooling/protocol/java-tooling-protocol'
import type {
  JavaRunConfiguration,
  JavaRunStatus
} from '../../../../../shared/java-tooling/run/java-run-configuration'
import { translate } from '@/i18n/i18n'

function failedStatus(): JavaRunStatus {
  return {
    state: 'failed',
    mode: null,
    message: translate(
      'javaTooling.webUnsupported',
      'Java tooling is not available in the web client.'
    )
  }
}

function defaultConfig(worktreeId: string): JavaRunConfiguration {
  return {
    worktreeId,
    name: 'Tomcat',
    modulePomPath: '',
    tomcatHome: '',
    contextPath: '/',
    httpPort: 8080,
    debugPort: 5005,
    vmOptions: ''
  }
}

export function createWebJavaToolingApi(): JavaToolingApi {
  return {
    resolveMaven: (args) =>
      Promise.resolve({
        rootPath: args.rootPath,
        pomPath: `${args.rootPath}/pom.xml`,
        modules: [],
        classpath: [],
        status: 'failed',
        error: translate(
          'javaTooling.webUnsupported',
          'Java tooling is not available in the web client.'
        )
      }),
    mavenModel: () => Promise.resolve(null),
    getMavenSettings: (args) =>
      Promise.resolve({
        worktreeId: args.worktreeId,
        mavenHome: '',
        userSettingsPath: '',
        localRepository: '',
        offline: false
      }),
    saveMavenSettings: (args) => Promise.resolve(args.settings),
    runMavenGoal: () =>
      Promise.reject(
        new Error(
          translate(
            'javaTooling.webUnsupported',
            'Java tooling is not available in the web client.'
          )
        )
      ),
    getRunConfiguration: (args) => Promise.resolve(defaultConfig(args.worktreeId)),
    discoverRuntimes: () => Promise.resolve({ jdks: [], tomcats: [] }),
    saveRunConfiguration: (args) => Promise.resolve(args.config),
    getEnvironment: () => Promise.resolve({}),
    startRun: () => Promise.resolve(failedStatus()),
    stopRun: () => Promise.resolve({ state: 'idle', mode: null }),
    runStatus: () => Promise.resolve({ state: 'idle', mode: null }),
    onRunLog: () => () => {},
    onRunStatus: () => () => {},
    debugCommand: () =>
      Promise.reject(
        new Error(
          translate(
            'javaTooling.webUnsupported',
            'Java tooling is not available in the web client.'
          )
        )
      ),
    onDebugEvent: () => () => {}
  }
}
