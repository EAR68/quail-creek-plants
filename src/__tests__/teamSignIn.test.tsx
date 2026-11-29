import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref, type RefObject } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const env = vi.hoisted(() => ({
  keyboard: [] as { event: string; fn: () => void }[],
  scrollToEnd: vi.fn(),
  verifyCode: vi.fn(async () => "That code didn't work."),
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
  Screen: (props: { children?: ReactNode; scrollRef?: RefObject<unknown> }) => {
    if (props.scrollRef) props.scrollRef.current = { scrollToEnd: env.scrollToEnd };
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

  it("scrolls Sign in above the keyboard once the keyboard has opened", async () => {
    tree = await toCodeStep();
    env.scrollToEnd.mockClear();
    const shown = env.keyboard.filter((entry) => entry.event === "keyboardDidShow");
    expect(shown.length).toBeGreaterThan(0);
    await act(async () => {
      shown.forEach((entry) => entry.fn());
    });
    expect(env.scrollToEnd).toHaveBeenCalled();
  });
});
