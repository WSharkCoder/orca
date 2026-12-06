import { cn } from '@/lib/class-names'
import breakpointDark from '@/assets/idea-icons/breakpoint_dark.svg'
import reloadDark from '@/assets/idea-icons/buildAutoReloadChanges_dark.svg'
import reloadLight from '@/assets/idea-icons/buildAutoReloadChanges.svg'
import breakpointLight from '@/assets/idea-icons/breakpoint.svg'
import copyDark from '@/assets/idea-icons/copy_dark.svg'
import copyLight from '@/assets/idea-icons/copy.svg'
import debugDark from '@/assets/idea-icons/debug_dark.svg'
import exceptionBreakpointDark from '@/assets/idea-icons/db_exception_breakpoint_dark.svg'
import exceptionBreakpointLight from '@/assets/idea-icons/db_exception_breakpoint.svg'
import methodBreakpointDark from '@/assets/idea-icons/db_method_breakpoint_dark.svg'
import methodBreakpointLight from '@/assets/idea-icons/db_method_breakpoint.svg'
import debugLight from '@/assets/idea-icons/debug.svg'
import evaluateDark from '@/assets/idea-icons/evaluateExpression_dark.svg'
import evaluateLight from '@/assets/idea-icons/evaluateExpression.svg'
import forceRunToCursorDark from '@/assets/idea-icons/forceRunToCursor_dark.svg'
import forceRunToCursorLight from '@/assets/idea-icons/forceRunToCursor.svg'
import forceStepIntoDark from '@/assets/idea-icons/forceStepInto_dark.svg'
import forceStepIntoLight from '@/assets/idea-icons/forceStepInto.svg'
import forceStepOverDark from '@/assets/idea-icons/forceStepOver_dark.svg'
import forceStepOverLight from '@/assets/idea-icons/forceStepOver.svg'
import mavenProject from '@/assets/idea-icons/mavenProject.svg'
import mavenSync from '@/assets/idea-icons/mavenLoadChanges.svg'
import muteDark from '@/assets/idea-icons/muteBreakpoints_dark.svg'
import pauseDark from '@/assets/idea-icons/pause_dark.svg'
import pauseLight from '@/assets/idea-icons/pause.svg'
import muteLight from '@/assets/idea-icons/muteBreakpoints.svg'
import popFrameDark from '@/assets/idea-icons/popFrame_dark.svg'
import popFrameLight from '@/assets/idea-icons/popFrame.svg'
import restartDark from '@/assets/idea-icons/restartDebug_dark.svg'
import restartLight from '@/assets/idea-icons/restartDebug.svg'
import resumeDark from '@/assets/idea-icons/resume_dark.svg'
import resumeLight from '@/assets/idea-icons/resume.svg'
import runDark from '@/assets/idea-icons/run_dark.svg'
import runLight from '@/assets/idea-icons/run.svg'
import runToCursorDark from '@/assets/idea-icons/runToCursor_dark.svg'
import runToCursorLight from '@/assets/idea-icons/runToCursor.svg'
import showCurrentFrameDark from '@/assets/idea-icons/showCurrentFrame_dark.svg'
import showCurrentFrameLight from '@/assets/idea-icons/showCurrentFrame.svg'
import springBootDark from '@/assets/idea-icons/springBoot_dark.svg'
import springBootLight from '@/assets/idea-icons/springBoot.svg'
import stepIntoDark from '@/assets/idea-icons/stepInto_dark.svg'
import stepIntoLight from '@/assets/idea-icons/stepInto.svg'
import stepOutDark from '@/assets/idea-icons/stepOut_dark.svg'
import stepOutLight from '@/assets/idea-icons/stepOut.svg'
import stepOverDark from '@/assets/idea-icons/stepOver_dark.svg'
import stepOverLight from '@/assets/idea-icons/stepOver.svg'
import stopDark from '@/assets/idea-icons/stop_dark.svg'
import stopLight from '@/assets/idea-icons/stop.svg'
import tomcat from '@/assets/idea-icons/tomcat.svg'
import viewBreakpointsDark from '@/assets/idea-icons/viewBreakpoints_dark.svg'
import viewBreakpointsLight from '@/assets/idea-icons/viewBreakpoints.svg'

type IconPair = { light: string; dark: string }

const ICONS = {
  run: { light: runLight, dark: runDark },
  debug: { light: debugLight, dark: debugDark },
  stop: { light: stopLight, dark: stopDark },
  restart: { light: restartLight, dark: restartDark },
  resume: { light: resumeLight, dark: resumeDark },
  stepOver: { light: stepOverLight, dark: stepOverDark },
  stepInto: { light: stepIntoLight, dark: stepIntoDark },
  stepOut: { light: stepOutLight, dark: stepOutDark },
  runToCursor: { light: runToCursorLight, dark: runToCursorDark },
  forceStepInto: { light: forceStepIntoLight, dark: forceStepIntoDark },
  forceStepOver: { light: forceStepOverLight, dark: forceStepOverDark },
  forceRunToCursor: { light: forceRunToCursorLight, dark: forceRunToCursorDark },
  showCurrentFrame: { light: showCurrentFrameLight, dark: showCurrentFrameDark },
  viewBreakpoints: { light: viewBreakpointsLight, dark: viewBreakpointsDark },
  popFrame: { light: popFrameLight, dark: popFrameDark },
  reloadChangedClasses: { light: reloadLight, dark: reloadDark },
  evaluate: { light: evaluateLight, dark: evaluateDark },
  muteBreakpoints: { light: muteLight, dark: muteDark },
  breakpoint: { light: breakpointLight, dark: breakpointDark },
  methodBreakpoint: { light: methodBreakpointLight, dark: methodBreakpointDark },
  exceptionBreakpoint: { light: exceptionBreakpointLight, dark: exceptionBreakpointDark },
  copy: { light: copyLight, dark: copyDark },
  pause: { light: pauseLight, dark: pauseDark },
  springBoot: { light: springBootLight, dark: springBootDark },
  mavenProject: { light: mavenProject, dark: mavenProject },
  mavenSync: { light: mavenSync, dark: mavenSync },
  tomcat: { light: tomcat, dark: tomcat }
} satisfies Record<string, IconPair>

export type IdeaIconName = keyof typeof ICONS

export function IdeaIcon({
  name,
  size = 16,
  className,
  title
}: {
  name: IdeaIconName
  size?: number
  className?: string
  title?: string
}): React.JSX.Element {
  const icon = ICONS[name]
  const common = {
    width: size,
    height: size,
    draggable: false,
    className: cn('shrink-0 select-none object-contain', className)
  }
  if (icon.light === icon.dark) {
    return <img src={icon.dark} alt={title ?? ''} title={title} {...common} />
  }
  return (
    <>
      <img
        src={icon.light}
        alt={title ?? ''}
        title={title}
        {...common}
        className={cn(common.className, 'dark:hidden')}
      />
      <img
        src={icon.dark}
        alt=""
        title={title}
        {...common}
        className={cn(common.className, 'hidden dark:block')}
      />
    </>
  )
}
