import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Words from "@/components/ui/Words";

const show = (text: string) => render(<p><Words>{text}</Words></p>).container.querySelector("p")!;

describe("숫자를 나누지 않는 문장", () => {
  it("쉼표가 든 숫자만 한 덩어리로 묶고 글은 그대로 둔다", () => {
    const sentence = show("4년 동안 빛 31,183개가 꺼지고 7,377개가 켜졌습니다.");
    expect(sentence).toHaveTextContent("4년 동안 빛 31,183개가 꺼지고 7,377개가 켜졌습니다.");
    const whole = [...sentence.querySelectorAll("span")];
    expect(whole.map((part) => part.textContent)).toEqual(["31,183", "7,377"]);
    for (const part of whole) expect(part).toHaveClass("whitespace-nowrap");
  });

  it("그런 숫자가 없으면 아무것도 더하지 않는다", () => {
    expect(show("초1, 고3, 1학년 99명").innerHTML).toBe("초1, 고3, 1학년 99명");
  });
});
