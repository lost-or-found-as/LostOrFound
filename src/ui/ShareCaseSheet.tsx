// src/ui/ShareCaseSheet.tsx
// T1.9CJ: «Få flere til å se etter den» (sketch «Facebook-deling»). Shows the share picture that
// Facebook will show, «Del på Facebook» (the phone's share sheet; Facebook takes the link and
// shows our picture and title), the tip about local lost-and-found groups, and the other ways.
// The app never posts anything itself and needs no Facebook sign-in.
import React, { useState } from "react";
import { Image, Platform, Share, StyleSheet, Text, View } from "react-native";
import { useI18n } from "../i18n/I18nProvider";
import { BottomSheet, Button } from "./kit";
import { theme } from "./theme";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** The public page and the share picture. */
  pageUrl: string;
  cardUrl: string;
  /** The text for apps that keep it (Messages, Mail); Facebook drops it. */
  message: string;
  /** «Kom hjem» (solved) instead of asking for help. */
  home?: boolean;
  onPoster?: () => void;
};

export function ShareCaseSheet({ visible, onClose, pageUrl, cardUrl, message, home = false, onPoster }: Props) {
  const { t } = useI18n();
  const [imageFailed, setImageFailed] = useState(false);

  const share = async () => {
    try {
      // iOS keeps the link apart from the text, so Facebook gets a clean link. Android has one text.
      if (Platform.OS === "ios") await Share.share({ url: pageUrl, message });
      else await Share.share({ message: `${message}\n${pageUrl}` });
    } catch {
      // Closed the share sheet: nothing to do.
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityLabel={t("common.close")}>
      <Text style={s.title} accessibilityRole="header">
        {t(home ? "shareSheet.titleHome" : "shareSheet.title")}
      </Text>
      <View style={s.preview}>
        {!imageFailed ? (
          <Image
            source={{ uri: cardUrl }}
            style={s.image}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
            accessibilityLabel={t("shareSheet.previewLabel")}
          />
        ) : null}
        <Text style={s.previewNote}>{t("shareSheet.previewNote")}</Text>
      </View>
      <Button label={t("shareSheet.facebook")} variant="brand" onPress={() => void share()} />
      <View style={s.tip}>
        <Text style={s.tipText}>{t(home ? "shareSheet.tipHome" : "shareSheet.tip")}</Text>
      </View>
      <View style={s.row}>
        <View style={s.half}>
          <Button label={t("caseDetail.share.link")} variant="neutral" onPress={() => void share()} />
        </View>
        {onPoster ? (
          <View style={s.half}>
            <Button label={t("caseDetail.share.poster")} variant="neutral" onPress={onPoster} />
          </View>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.text },
  preview: { borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  image: { width: "100%", aspectRatio: 1200 / 630, backgroundColor: theme.colors.divider },
  previewNote: { paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: theme.colors.textSecondary },
  tip: { borderRadius: 12, padding: 12, backgroundColor: theme.tone.info.bg, borderWidth: 1, borderColor: theme.tone.info.border },
  tipText: { fontSize: 13, lineHeight: 19, color: theme.tone.info.fg },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
});
