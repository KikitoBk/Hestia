#!/bin/bash
# Runs the tests on the Android that is plugged in or emulated, and says what went wrong.
# After: ./gradlew :app:assembleDebug :app:assembleDebugAndroidTest
app=io.github.kikitobk.hestia
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell settings put global hide_error_dialogs 1
adb logcat -c
adb shell am instrument -w -r "$app.test/androidx.test.runner.AndroidJUnitRunner" | tee result.txt
grep -q "^OK (" result.txt && exit 0
adb logcat -d -t 300 AndroidRuntime:E chromium:I "*:S"
exit 1
