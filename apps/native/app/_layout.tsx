import "@/global.css"
import { QueryClientProvider } from "@tanstack/react-query"
import { useFonts } from "expo-font"
import { isLiquidGlassAvailable } from "expo-glass-effect"
import { Stack } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { HeroUINativeProvider, useThemeColor } from "heroui-native"
import type { ComponentProps } from "react"
import { useEffect, useState } from "react"
import { I18nextProvider, useTranslation } from "react-i18next"
import { ActivityIndicator, Platform, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { KeyboardProvider } from "react-native-keyboard-controller"

import { FirstLaunchHandler } from "@/components/first-launch-handler"
import { OnboardingDraftApplier } from "@/components/onboarding/onboarding-draft-applier"
import { AppThemeProvider, useAppTheme } from "@/contexts/app-theme-context"
import { DataServiceProvider } from "@/contexts/data-service-context"
import { LocalModeProvider, useLocalMode } from "@/contexts/local-mode-context"
import { authClient } from "@/lib/auth-client"
import { i18n } from "@/lib/i18n"
import { queryClient } from "@/utils/orpc"

SplashScreen.preventAutoHideAsync()

export const unstable_settings = {
  initialRouteName: "(auth)"
}

/**
 * Protected Routes Navigator
 * Uses Stack.Protected for declarative route guarding (SDK 53+)
 * - Automatically handles deep link protection
 * - Navigates automatically when auth state changes
 * - Supports local mode (skip login) for offline-first usage
 */
function StackLayout() {
  const { t } = useTranslation()
  const { isDark } = useAppTheme()
  const { data: session, isPending: isAuthPending } = authClient.useSession()
  const { isLocalMode, isLoading: isLocalModeLoading } = useLocalMode()

  const backgroundColor = useThemeColor("background")
  const foregroundColor = useThemeColor("foreground")

  // iOS 26+ Liquid Glass: 系统会自动应用玻璃效果
  const isLiquidGlass = Platform.OS === "ios" && isLiquidGlassAvailable()
  const blurEffect = isDark ? "dark" : "light"

  const isAuthenticated = !!session?.user
  // User can access protected routes if authenticated OR in local mode
  const canAccessApp = isAuthenticated || isLocalMode

  // Show loading while checking auth state or local mode state
  // Only the first check blocks: the session refetches whenever the app
  // returns to the foreground, and swapping the Stack for a spinner then
  // would unmount whatever the reader was in the middle of (onboarding).
  const isLoading = isAuthPending || isLocalModeLoading
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  useEffect(() => {
    if (!isLoading) setHasLoadedOnce(true)
  }, [isLoading])

  if (isLoading && !hasLoadedOnce) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" />
      </View>
    )
  }

  // Shared look for screens pushed on top of the tabs (profile, Japanese).
  const detailScreenOptions = {
    headerTitleAlign: "center",
    // iOS 26 Liquid Glass: headerTransparent 让内容可以延伸到 header 下方
    headerTransparent: true,
    // 非 Liquid Glass 环境使用模糊效果
    headerBlurEffect: isLiquidGlass ? undefined : blurEffect,
    headerTintColor: foregroundColor,
    // Follows the app's theme; the default is light, with dark button icons.
    headerUserInterfaceStyle: isDark ? "dark" : "light",
    headerTitleStyle: {
      fontFamily: "Inter_600SemiBold"
    },
    // 禁用 header 底部的阴影/分隔线
    headerShadowVisible: false,
    headerStyle: {
      backgroundColor: Platform.select({
        ios: undefined,
        android: backgroundColor
      })
    },
    headerBackButtonDisplayMode: "generic",
    gestureEnabled: true,
    gestureDirection: "horizontal",
    fullScreenGestureEnabled: !isLiquidGlass,
    contentStyle: {
      backgroundColor
    }
  } satisfies ComponentProps<typeof Stack.Screen>["options"]

  // Sheets sit over everything, tab bar included (system form sheet).
  const sheetScreenOptions = {
    presentation: "formSheet",
    sheetGrabberVisible: true,
    sheetAllowedDetents: [0.75, 1],
    headerShown: true,
    headerTitleAlign: "center",
    headerShadowVisible: false,
    headerTintColor: foregroundColor,
    headerStyle: { backgroundColor },
    contentStyle: { backgroundColor }
  } satisfies ComponentProps<typeof Stack.Screen>["options"]

  return (
    // The card colour behind every root screen, so switching from sign-up
    // to the tabs never shows the default white in dark mode.
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor },
        // On iOS each native screen picks its own clock colour, and its
        // default follows the system theme, not the one chosen in the app.
        statusBarStyle: isDark ? "light" : "dark"
      }}
    >
      {/* Protected routes for authenticated users or local mode */}
      <Stack.Protected guard={canAccessApp}>
        <Stack.Screen
          name="(tabs)"
          options={{ animation: "none", headerShown: false }}
        />
        <Stack.Screen
          name="profile"
          options={{ ...detailScreenOptions, title: t("nav.profile") }}
        />
        <Stack.Screen
          name="settings"
          options={{ ...detailScreenOptions, title: t("common.settings") }}
        />
        <Stack.Screen
          name="welcome"
          options={{ headerShown: false, presentation: "fullScreenModal" }}
        />
        <Stack.Screen
          name="japanese/word/[id]"
          options={{ ...detailScreenOptions, title: "" }}
        />
        <Stack.Screen
          name="japanese/read"
          options={{
            ...detailScreenOptions,
            title: t("japanese.reading.title")
          }}
        />
        <Stack.Screen
          name="japanese/saved/index"
          options={{
            ...detailScreenOptions,
            headerLargeTitle: true,
            headerLargeTitleShadowVisible: false,
            title: t("japanese.saved.title")
          }}
        />
        <Stack.Screen
          name="japanese/saved/[id]"
          options={{
            ...detailScreenOptions,
            // Solid: the text would show through behind the two-line title.
            headerTransparent: false,
            headerBlurEffect: undefined,
            headerStyle: { backgroundColor },
            title: ""
          }}
        />
        {/* Daily vocabulary: an immersive session plus two system form sheets. */}
        <Stack.Screen
          name="japanese/study"
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="japanese/books"
          options={{
            ...sheetScreenOptions,
            title: t("japanese.daily.books.title")
          }}
        />
        <Stack.Screen
          name="japanese/plan"
          options={{
            ...sheetScreenOptions,
            title: t("japanese.daily.plan.title")
          }}
        />
      </Stack.Protected>

      {/* Protected routes for unauthenticated users (not in local mode) */}
      <Stack.Protected guard={!canAccessApp}>
        {/* No edge swipe: on a first run the signed-out area sits on the
            not-found redirect, and swiping it away re-ran that redirect
            into sign-in. */}
        <Stack.Screen
          name="(auth)"
          options={{ gestureEnabled: false, headerShown: false }}
        />
      </Stack.Protected>
    </Stack>
  )
}

/** Follows the theme picked in the app, which can differ from the system's. */
function ThemedStatusBar() {
  const { isDark } = useAppTheme()
  return <StatusBar style={isDark ? "light" : "dark"} />
}

export default function Layout() {
  const [loaded, error] = useFonts({
    LeckerliOne: require("@/assets/fonts/LeckerliOne.ttf")
  })

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync()
    }
  }, [loaded, error])

  if (!(loaded || error)) {
    return null
  }

  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <KeyboardProvider>
            <AppThemeProvider>
              <LocalModeProvider>
                <DataServiceProvider>
                  <HeroUINativeProvider>
                    <ThemedStatusBar />
                    <StackLayout />
                    <FirstLaunchHandler />
                    <OnboardingDraftApplier />
                  </HeroUINativeProvider>
                </DataServiceProvider>
              </LocalModeProvider>
            </AppThemeProvider>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </I18nextProvider>
  )
}
