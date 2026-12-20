// The terminal report and the line-oriented pipe format share the same checks.
// Explicit color flags also select the report layout when capturing a transcript.
export type ColorFlag = '--color' | '--no-color';

export function terminal(flag?: ColorFlag) {
  const tty = !!process.stdout.isTTY;
  const capable = tty && process.env.TERM !== 'dumb';
  const force = !!process.env.CLICOLOR_FORCE && process.env.CLICOLOR_FORCE !== '0';
  const color = flag ? flag === '--color' : !process.env.NO_COLOR && (capable || force);
  const style = (n: number) => (s: string): string => color ? `\x1b[${n}m${s}\x1b[0m` : s;
  const bold = style(1), dim = style(2);
  const width = Math.max(1, Math.min(72, (process.stdout.columns || 80) - 3));
  const rule = `  ${dim('─'.repeat(width))}\n`;
  return {
    report: tty || !!flag, animate: capable && color, width, rule,
    bold, dim, red: style(31), green: style(32), yellow: style(33), cyan: style(36),
    heading: (name: string) => `\n  ${bold('GSD Toolkit')}${dim('  /  ')}${bold(name)}\n${rule}`,
  };
}

export type Terminal = ReturnType<typeof terminal>;
