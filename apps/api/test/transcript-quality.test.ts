import { describe, expect, it } from "vitest";
import { transcriptQuality } from "../src/lib/transcript-quality";

const excerpt = (content: string, endTime = "00:00:12,500") => ({ content, startTime: "00:00:00,000", endTime });

describe("advisory transcript quality", () => {
  it("flags repeated counting and broad legacy timing without claiming an ASR error", () => {
    const content = Array.from({ length: 35 }, (_, i) => `${i + 1}機倒したから残り${35 - i}機です。`).join(" ");
    const result = transcriptQuality(excerpt(content, "00:04:56,000"));
    expect(result.flags).toEqual(["coarse_timing", "high_repetition"]);
    expect(result.interval_seconds).toBe(296);
    expect(result.note).toContain("repetition may be legitimate");
    expect(result.note).toContain("do not discard");
  });
  it("keeps ordinary repeated terminology usable and bounds analysis of huge text", () => {
    const result = transcriptQuality(excerpt("NANDはANDの出力を反転する。入力AとBが両方1のときだけ0を出力する。同じ信号をNANDの両端に入力するとNOT回路を作れる。"));
    expect(result.flags).toEqual([]);
    expect(result.interval_seconds).toBe(12.5);
    expect(transcriptQuality(excerpt("repeat this phrase ".repeat(2000))).text_sampled).toBe(true);
  });
  it("allows legitimately repetitive material, with an advisory flag rather than exclusion", () => {
    const content = "Repeat after me: hello, how are you? ".repeat(20);
    expect(transcriptQuality(excerpt(content)).flags).toEqual(["high_repetition"]);
  });
  it("handles search timestamps without milliseconds and unknown times", () => {
    expect(transcriptQuality({ content: "talk", startTime: "00:00:20", endTime: "00:01:30" }).flags).toEqual(["coarse_timing"]);
    expect(transcriptQuality({ content: "talk", startTime: "invalid", endTime: "invalid" }).interval_seconds).toBeNull();
  });
});

describe("unpunctuated automatic captions", () => {
  // Shape of a YouTube Japanese ASR track: spaces, no sentence punctuation, homophone errors.
  const asr = "えっと今日は 生息 行列について やっていきます 生息 行列っていうのは 逆行列を持つ 行列のことで 政策 行列とも 言われることがあって 行列式が ゼロじゃない というのが 条件になります それでは 例を見て いきましょう";
  it("flags long unpunctuated speech as likely raw automatic captions", () => {
    const result = transcriptQuality(excerpt(asr));
    expect(result.flags).toContain("unpunctuated_speech");
    expect(result.punctuation_per_100_chars).toBe(0);
    expect(result.note).toContain("automatic captions");
  });
  it("does not flag punctuated subtitles or short fragments", () => {
    const edited = "今日は正則行列について説明します。正則行列とは、逆行列を持つ行列のことです。行列式がゼロでないことが条件になります。それでは、例を見ていきましょう。次に、2×2の場合を考えます。";
    expect(transcriptQuality(excerpt(edited)).flags).toEqual([]);
    expect(transcriptQuality(excerpt("Today we look at regular matrices. A matrix is invertible when its determinant is nonzero. Let us see an example now.")).flags).toEqual([]);
    expect(transcriptQuality(excerpt("はい では次")).flags).toEqual([]);
  });
});
