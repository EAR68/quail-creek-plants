import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref, type RefObject } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const env = vi.hoisted(() => ({
  keyboard: [] as { event: string; fn: () => void }[],
  scrollToEnd: vi.fn(),
  scrollTo: vi.fn(),
  verifyCode: vi.fn(async () => "That code didn't work."),
  viewport: null as null | ((height: number, contentTop: number) => void),
}));

function host(name: string) {
  return function Host(props: { children?: ReactNode }) {
    return createElement(name, props, props.children);
  };
}

vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility() {} },
  Keyboard: {
    addListener: (event: string, fn: () => void) => {
      const entry = { event, fn };
      env.keyboard.push(entry);
      return { remove: () => { env.keyboard = env.keyboard.filter((item) => item !== entry); } };
    },
  },
  Platform: { OS: "android", select: (choices: Record<string, unknown>) => choices.android },
  Pressable: host("Pressable"),
  ScrollView: host("ScrollView"),
  StyleSheet: { create: (styles: unknown) => styles },
  TextInput: forwardRef(function TextInput(props: Record<string, unknown>, ref: Ref<{ focus: () => void }>) {
    useImperativeHandle(ref, () => ({ focus() {} }));
    return createElement("TextInput", props);
  }),
  View: host("View"),
}));
vi.mock("expo-router", () => ({ router: { back: vi.fn() } }));
vi.mock("@/components/Screen", () => ({
  Screen: (props: { children?: ReactNode; scrollRef?: RefObject<unknown>; onViewport?: (height: number, contentTop: number) => void }) => {
    if (props.scrollRef) props.scrollRef.current = { scrollToEnd: env.scrollToEnd, scrollTo: env.scrollTo };
    env.viewport = props.onViewport ?? null;
    return createElement("Screen", null, props.children);
  },
}));
vi.mock("@/components/ui", () => ({ AppText: host("AppText"), BackBar: host("BackBar") }));
vi.mock("@/state/TeamAuth", () => ({
  useTeamAuth: () => ({ sendCode: async () => null, verifyCode: env.verifyCode }),
}));

import TeamSignInScreen from "@/app/team-sign-in";

function input(tree: ReactTestRenderer, label: string): ReactTestInstance {
  return tree.root.find((node) => String(node.type) === "TextInput" && node.props.accessibilityLabel === label);
}

async function toCodeStep(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(createElement(TeamSignInScreen));
  });
  await act(async () => {
    input(tree, "Email").props.onChangeText("eric@example.com");
  });
  await act(async () => {
    tree.root.find((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Send code").props.onPress();
    await Promise.resolve();
  });
  return tree;
}

describe("team sign-in at large text (VC47-04)", () => {
  let tree: ReactTestRenderer | null = null;
  beforeEach(() => {
    env.keyboard = [];
    env.scrollToEnd.mockClear();
    env.verifyCode.mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = null;
  });

  it("the keyboard's done key signs in once all 6 digits are in", async () => {
    tree = await toCodeStep();
    const code = input(tree, "6-digit code");
    expect(code.props.returnKeyType).toBe("done");
    await act(async () => {
      code.props.onChangeText("12345");
    });
    await act(async () => {
      input(tree!, "6-digit code").props.onSubmitEditing();
    });
    expect(env.verifyCode).not.toHaveBeenCalled();
    await act(async () => {
      input(tree!, "6-digit code").props.onChangeText("123456");
    });
    await act(async () => {
      input(tree!, "6-digit code").props.onSubmitEditing();
      await Promise.resolve();
    });
    expect(env.verifyCode).toHaveBeenCalledTimes(1);
    expect(env.verifyCode.mock.calls[0]).toEqual(expect.arrayContaining(["eric@example.com", "123456"]));
  });

  it("VC48-01: once the keyboard is up, scrolls the code field to just below the Back bar, not past it", async () => {
    tree = await toCodeStep();
    env.scrollToEnd.mockClear();
    env.scrollTo.mockClear();
    const block = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "code-block");
    await act(async () => {
      block.props.onLayout({ nativeEvent: { layout: { x: 0, y: 612, width: 360, height: 180 } } });
    });
    const shown = env.keyboard.filter((entry) => entry.event === "keyboardDidShow");
    expect(shown.length).toBeGreaterThan(0);
    await act(async () => {
      shown.forEach((entry) => entry.fn());
    });
    expect(env.scrollTo).toHaveBeenLastCalledWith({ y: 612, animated: true });
    expect(env.scrollToEnd).not.toHaveBeenCalled();
    await act(async () => {
      input(tree!, "6-digit code").props.onFocus();
    });
    expect(env.scrollTo).toHaveBeenCalledTimes(2);
    expect(env.scrollToEnd).not.toHaveBeenCalled();
  });

  it("VC48-01: Sign in sits right under the code field so both fit above the keyboard", async () => {
    tree = await toCodeStep();
    const block = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "code-block");
    const signIn = block.findAll((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Sign in");
    expect(signIn).toHaveLength(1);
  });

  it("VC49-07: at 2x with the keyboard up and an error showing, scrolls until Sign in is fully visible", async () => {
    tree = await toCodeStep();
    env.scrollTo.mockClear();
    const block = () => tree!.root.find((node) => String(node.type) === "View" && node.props.testID === "code-block");
    await act(async () => {
      block().props.onLayout({ nativeEvent: { layout: { x: 0, y: 612, width: 360, height: 420 } } });
    });
    // The screen shrank above the keyboard: 400 px tall, content starts 88 px down (below the Back bar).
    expect(env.viewport).toBeTypeOf("function");
    await act(async () => {
      env.viewport?.(400, 88);
    });
    await act(async () => {
      input(tree!, "6-digit code").props.onChangeText("123456");
    });
    await act(async () => {
      input(tree!, "6-digit code").props.onSubmitEditing();
      await Promise.resolve();
    });
    const signIn = block().findAll((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Sign in")[0];
    await act(async () => {
      signIn.props.onLayout({ nativeEvent: { layout: { x: 0, y: 300, width: 360, height: 64 } } });
    });
    await act(async () => {
      env.keyboard.filter((entry) => entry.event === "keyboardDidShow").forEach((entry) => entry.fn());
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
    // Sign in bottom = 612 + 300 + 64 = 976 in the column; on screen at 976 + 88 - y. It must be <= 400 - 8.
    const last = env.scrollTo.mock.calls.at(-1)?.[0] as { y: number };
    expect(976 + 88 - last.y).toBeLessThanOrEqual(400 - 8);
    expect(last.y).toBeGreaterThan(612);
  });

  it("VC49-07: when it all fits, the code field still sits just below the Back bar", async () => {
    tree = await toCodeStep();
    env.scrollTo.mockClear();
    const block = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "code-block");
    await act(async () => {
      block.props.onLayout({ nativeEvent: { layout: { x: 0, y: 612, width: 360, height: 180 } } });
      env.viewport?.(700, 88);
    });
    const signIn = block.findAll((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Sign in")[0];
    await act(async () => {
      signIn.props.onLayout({ nativeEvent: { layout: { x: 0, y: 110, width: 360, height: 64 } } });
    });
    await act(async () => {
      env.keyboard.filter((entry) => entry.event === "keyboardDidShow").forEach((entry) => entry.fn());
    });
    expect(env.scrollTo).toHaveBeenLastCalledWith({ y: 612, animated: true });
  });
});
