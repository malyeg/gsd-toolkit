// gsdt-screens shares the screen workflow with the existing gsdt-ui command.
import { main as uiMain, usageText } from './ui.ts';

export async function main(argv: string[]): Promise<number> {
  if (argv.length === 0 || ['-h', '--help', 'help'].includes(argv[0] ?? '')) {
    const help = usageText().replaceAll('gsdt-ui', 'gsdt-screens') + `
Independent reviews:
  gsdt-screens validate [<N>]    prepare or check the independent design review
  gsdt-screens audit [<N>]       prepare or check the independent exploratory review after browser checks
  gsdt-screens findings [<N>]    read-only summary of open reviews and findings
`;
    if (argv.length === 0) {
      process.stderr.write(help);
      return 64;
    }
    process.stdout.write(help);
    return 0;
  }
  return uiMain(argv);
}
