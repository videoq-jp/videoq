/**
 * Cross-checks numbers read from images against nearby subtitles.
 *
 * Vision models misread dense numeric slides (kernel weights, matrices) and
 * report them confidently. Subtitles are not ground truth either, but when the
 * speaker states numbers near the inspected interval and the image reading
 * contains values the speaker never says, the caller must not present the image
 * reading as certain. Advisory only: page numbers, labels or values the speaker
 * skips can also appear on screen.
 */
export type VisualTranscriptCheck = {
  status: "consistent" | "mismatch" | "not_comparable";
  visual_only_numbers: string[];
  transcript_numbers: string[];
  note: string;
};

const MAX_LISTED = 20;

/**
 * Normalizes full-width digits so "２５６" and "256" compare equal. Commas are
 * list separators here ("1, 4, 6"), never thousands separators: a kernel row
 * "36,256" must stay two values.
 */
export function extractNumbers(text: string): Set<string> {
  const numbers = new Set<string>();
  for (const match of text.normalize("NFKC").matchAll(/\d+(?:\.\d+)?/g)) {
    // Leading zeros and trailing decimal zeros are not different values.
    numbers.add(String(Number(match[0])));
  }
  return numbers;
}

export function checkVisualNumbersAgainstTranscript(
  visualTexts: readonly string[], transcriptTexts: readonly string[],
): VisualTranscriptCheck {
  const visual = new Set(visualTexts.flatMap(text => [...extractNumbers(text)]));
  const transcript = new Set(transcriptTexts.flatMap(text => [...extractNumbers(text)]));
  const sort = (values: Iterable<string>) => [...values].sort((a, b) => Number(a) - Number(b)).slice(0, MAX_LISTED);
  const transcriptNumbers = sort(transcript);
  if (!visual.size || !transcript.size) {
    return {
      status: "not_comparable", visual_only_numbers: [], transcript_numbers: transcriptNumbers,
      note: visual.size
        ? "Nearby subtitles state no numbers, so image-read numbers could not be cross-checked. Treat them as unverified readings."
        : "No numbers were read from the images.",
    };
  }
  const visualOnly = sort([...visual].filter(value => !transcript.has(value)));
  if (!visualOnly.length) {
    return {
      status: "consistent", visual_only_numbers: [], transcript_numbers: transcriptNumbers,
      note: "Every number read from the images also appears in nearby subtitles. This does not confirm their positions in a table or equation.",
    };
  }
  return {
    status: "mismatch", visual_only_numbers: visualOnly, transcript_numbers: transcriptNumbers,
    note: "Some numbers read from the images do not appear in nearby subtitles. Image readings of dense numbers are error-prone: prefer values the speaker states, check sums or symmetry where they apply, and tell the user about the discrepancy instead of presenting the image reading as certain. Page numbers or labels can also cause a mismatch.",
  };
}
