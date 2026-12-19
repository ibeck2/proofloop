import { describe, expect, it } from "vitest";
import { entryPayload, maxEntryLength } from "./studentEntry";

describe("学生の応募と質問", () => {
  const apply = {
    kind: "application" as const,
    consent: true,
    message: "  参加希望  ",
  };
  it("保存する同意版・応募文・種別をそろえる", () => {
    expect(entryPayload("u", "o", apply)).toEqual({
      user_id: "u",
      organization_id: "o",
      source: "ProofLoop",
      status: "active",
      current_step: "新規応募",
      is_chat_only: false,
      sharing_consent_version: "club-entry-v1",
      applicant_message: "参加希望",
    });
    expect(
      entryPayload("u", "o", { ...apply, message: "  " }).applicant_message,
    ).toBeNull();
  });
  it("同意なし・長すぎる応募文を拒否する", () => {
    expect(() =>
      entryPayload("u", "o", { ...apply, consent: false }),
    ).toThrow();
    expect(() =>
      entryPayload("u", "o", {
        ...apply,
        message: "あ".repeat(maxEntryLength + 1),
      }),
    ).toThrow();
  });
  it("質問を応募として扱わず、機能が停止中なら作成しない", () => {
    expect(() =>
      entryPayload("u", "o", { kind: "inquiry", chatEnabled: false }),
    ).toThrow();
    expect(
      entryPayload("u", "o", { kind: "inquiry", chatEnabled: true }),
    ).toMatchObject({
      status: "active",
      source: "ProofLoop",
      current_step: "メッセージ",
      is_chat_only: true,
      sharing_consent_version: null,
      applicant_message: null,
    });
  });
});
