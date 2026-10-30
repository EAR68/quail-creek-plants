import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { AppText } from "@/components/ui";
import { colors } from "@/theme/colors";

const PHONE = /\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/g;

export function phoneNumbers(text: string): string[] {
  return [...new Set(text.match(PHONE) ?? [])];
}

export function FormattedText({ text }: { text: string }) {
  const paragraphs = text.split(/\n\n+/);
  const phones = phoneNumbers(text);
  return (
    <View style={styles.block}>
      {paragraphs.map((paragraph) => (
        <AppText key={paragraph} selectable={false}>
          {renderParagraph(paragraph)}
        </AppText>
      ))}
      {phones.map((phone) => (
        <Pressable
          key={phone}
          accessibilityRole="button"
          accessibilityLabel={`Call ${phone}`}
          onPress={() => void callPhone(phone)}
          style={({ pressed }) => [styles.call, pressed && styles.callPressed]}
        >
          <AppText kind="button" color={colors.white}>
            Call {phone}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

function renderParagraph(paragraph: string) {
  const match = /^(DANGER|CAUTION)\b:?\s*/i.exec(paragraph);
  if (!match) return paragraph;
  const word = match[1].toUpperCase();
  return (
    <Text selectable={false}>
      <Text selectable={false} style={styles.warningWord}>
        {word}:{" "}
      </Text>
      {paragraph.slice(match[0].length)}
    </Text>
  );
}

async function callPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  try {
    await Linking.openURL(`tel:${digits}`);
  } catch {
    // The number stays on the page if this phone cannot start a call.
  }
}

export async function openLink(url: string) {
  try {
    if (Platform.OS === "web") {
      await Linking.openURL(url);
      return;
    }
    await WebBrowser.openBrowserAsync(url);
  } catch {
    try {
      await Linking.openURL(url);
    } catch {
      // Leave the reader on this page if the link cannot open.
    }
  }
}

const styles = StyleSheet.create({
  block: {
    gap: 12,
  },
  warningWord: {
    fontWeight: "800",
    color: colors.danger,
  },
  call: {
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: colors.sage,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  callPressed: {
    opacity: 0.85,
  },
});
