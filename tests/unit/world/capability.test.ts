import { describe, expect, it } from "vitest";
import { chooseWorld, isSoftwareRenderer } from "@/components/world/capability";

const APPLE = "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)";
const SWIFTSHADER = "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)";
const ask = (change: Partial<Parameters<typeof chooseWorld>[0]>) => chooseWorld({ renderer: APPLE, fxOff: false, allowForce: false, search: "", ...change });

describe("isSoftwareRenderer", () => {
  it("knows the renderers that draw on the CPU", () => {
    for (const name of [SWIFTSHADER, "llvmpipe (LLVM 15.0.7, 256 bits)", "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)", "Software Rasterizer"])
      expect(isSoftwareRenderer(name), name).toBe(true);
    for (const name of [APPLE, "Adreno (TM) 740", "Mali-G78", "Apple GPU", "WebKit WebGL", "Mozilla"]) expect(isSoftwareRenderer(name), name).toBe(false);
  });
});

describe("chooseWorld", () => {
  it("draws the lights on a real graphics chip only", () => {
    expect(ask({})).toBe("auto");
    expect(ask({ renderer: SWIFTSHADER })).toBe("off");
    expect(ask({ renderer: null })).toBe("off");
  });

  it("obeys the emergency switch", () => {
    expect(ask({ fxOff: true })).toBe("off");
  });

  it("can be forced from the address in a test build, never on the published site", () => {
    expect(ask({ renderer: SWIFTSHADER, allowForce: true, search: "?world=1" })).toBe("auto");
    expect(ask({ allowForce: true, search: "?world=gl" })).toBe("webgl");
    expect(ask({ allowForce: true, search: "?world=0" })).toBe("off");
    expect(ask({ renderer: SWIFTSHADER, search: "?world=1" })).toBe("off");
    expect(ask({ search: "?world=0" })).toBe("auto");
  });
});
