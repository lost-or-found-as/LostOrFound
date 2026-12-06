// src/lib/useBackToProfile.ts
// T1.9CF: Mine saker and Meldinger are tabs, but Profile also links to them. Opened from Profile
// (?from=profile) they show a back button, and Android's back key, that return to Profile.
// The mark is cleared when the tab loses focus, so the tab bar opens them without a back button.
import { useCallback } from "react";
import { BackHandler } from "react-native";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";

export const FROM_PROFILE = "profile";

export function useBackToProfile(): (() => void) | undefined {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const fromProfile = from === FROM_PROFILE;

  const clear = useCallback(() => {
    navigation.setParams({ from: undefined } as never);
  }, [navigation]);

  const back = useCallback(() => {
    clear();
    router.navigate("/(tabs)/profile");
  }, [clear, router]);

  useFocusEffect(
    useCallback(() => {
      if (!fromProfile) return undefined;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        back();
        return true;
      });
      return () => {
        sub.remove();
        clear();
      };
    }, [fromProfile, back, clear]),
  );

  return fromProfile ? back : undefined;
}
