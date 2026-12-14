// Unrecognized prose remains available for review. Compare explicit claims
// without interpreting input quantities as expected results.
type Outcome = { field: string; value: string; unit: string; written: string };
const decimal = /[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/.source;
const marked = new RegExp('\\[expect\\s+([\\w.-]+)\\s*=\\s*(\\$?)(' + decimal + ')\\s*([^\\s\\]]*)\\]', 'gi');
const money = new RegExp('(?<![\\w.,+\\-$€£])(?:\\$(' + decimal + ')|(' + decimal + ')\\s+(cents?|dollars?))\\s*(per\\s+person|each|/\\s*share|extra)\\b', 'gi');
const reference = /(?<![\w-])(?:(\d+(?:\.\d+)*)\/)?(EX-\d+)(?!\w)/g;

function amount(field: string, num: string, unit: string, written: string): Outcome {
  const dollars = /^(?:\$|dollars?)$/i.test(unit);
  const parts = num.replaceAll(',', '').replace(/^[+-]/, '').split('.');
  const fraction = parts[1] ?? '';
  const digits = (parts[0] ?? '') + fraction + (dollars ? '00' : '');
  // Decimal strings retain precision for both very large and fractional units.
  const split = digits.length - fraction.length;
  const whole = digits.slice(0, split).replace(/^0+(?=\d)/, '');
  const tail = digits.slice(split).replace(/0+$/, '');
  const sign = num.startsWith('-') && /[1-9]/.test(digits) ? '-' : '';
  return { field: field.toLowerCase(), value: sign + whole + (tail ? '.' + tail : ''),
    unit: dollars || /^cents?$/i.test(unit) ? 'cent' : unit, written };
}

export function exampleOutcomes(text: string): Outcome[] {
  const accepted = text.split(/\s+[—–-]\s*not\s*:/i, 1)[0] ?? '';
  const outcomes: Outcome[] = [];
  for (const m of accepted.matchAll(marked)) {
    if (m[2] && m[4]) continue;
    outcomes.push(amount(m[1]!, m[3]!, m[2] || m[4] || '', m[0]));
  }
  const arrow = /(?:=>|→|\b(?:expects?|expected(?: result)?)\s*[:=])\s*/i.exec(accepted);
  const result = arrow ? accepted.slice(arrow.index + arrow[0].length) : accepted.replace(/^\s*[:—-]?\s*/, '');
  if (!arrow && !/^(?:\$|[+-]?\d+[\d,.]*\s+(?:cents?|dollars?)\b)/i.test(result)) return outcomes;
  for (const m of result.matchAll(money)) {
    const field = m[4]!.toLowerCase() === 'extra' ? 'extra' : 'share';
    outcomes.push(amount(field, m[1] ?? m[2]!, m[1] ? '$' : m[3]!, m[0]));
  }
  return outcomes;
}

export function exampleClaims(line: string): { phase?: string; id: string; outcomes: Outcome[] }[] {
  const refs = [...line.matchAll(reference)];
  return refs.map((ref, i) => {
    const description = line.slice(ref.index + ref[0].length, refs[i + 1]?.index);
    const outcomes = exampleOutcomes(description);
    // Attach the unit and field to the actual literal used by an assertion.
    // Do not evaluate code or infer a unit from variable names.
    const annotation = /^\s+expect\s+([\w.-]+)(?:\s+in\s+([\w%/.-]+))?\s*\*\//i.exec(description);
    if (annotation) {
      const literal = /(?:^|[(,=:])\s*([+-]?[0-9]+(?:\.[0-9]+)?)\s*\/\*\s*$/.exec(line.slice(0, ref.index));
      if (literal) {
        const unit = annotation[2] ?? '';
        outcomes.push(amount(annotation[1]!, literal[1]!, unit, [literal[1], unit].filter(Boolean).join(' ')));
      }
    }
    return { phase: ref[1], id: ref[2]!, outcomes };
  });
}

export function outcomeDifferences(expected: Outcome[], actual: Outcome[]): string[] {
  const differences: string[] = [];
  for (const claim of actual) {
    const matches = expected.filter((item) => item.field === claim.field);
    const first = matches[0];
    // A scenario can have successive results. Compare only unambiguous fields.
    if (!first || matches.some((item) => item.value !== first.value || item.unit !== first.unit)) continue;
    if (claim.value !== first.value || claim.unit !== first.unit) {
      differences.push(claim.field + ': expected ' + first.written + ', found ' + claim.written);
    }
  }
  return differences;
}
