# Window Measure Android

This project wraps the existing Window Measure web app inside a native Android shell built with a WebView.

## What is included

- The original app files are copied into the Android project asset bundle.
- The app serves its bundled web UI from a secure local HTTPS origin using AndroidX WebViewAssetLoader. This supports ES modules, IndexedDB, and service-worker offline caching without granting file-URL access to JavaScript.
- File upload support is enabled for backup import flows.
- Mobile-friendly configuration keeps the app running in portrait mode with a dedicated theme.

## Project structure

- `app/src/main/assets/` contains the web app source
- `app/src/main/java/com/windowmeasure/app/MainActivity.java` is the Android entry point
- `app/src/main/res/` contains the app theme, colours, and launcher icon

## Run in Android Studio

1. Open this folder in Android Studio.
2. Allow Gradle sync to complete.
3. Connect a device or launch an emulator.
4. Click Run to install the app.

## Build a signed release APK

Keep the release keystore and its passwords private. The project reads signing
details from environment variables; it does not store credentials in Gradle files.
If none are set, a release build is unsigned. If only some are set, Gradle stops
with an error rather than silently producing an unsigned APK.

1. Create a release keystore with Android Studio's bundled `keytool` (the default
   installation path is shown below; adjust it if Android Studio is installed
   elsewhere). Keep the keystore backed up somewhere private:

   ```powershell
   & "$env:ProgramFiles\Android\Android Studio\jbr\bin\keytool.exe" `
     -genkeypair -v `
     -keystore "$env:USERPROFILE\window-measure-release.jks" `
     -alias windowmeasure `
     -keyalg RSA -keysize 2048 -validity 10000
   ```

2. In the same PowerShell session, set the signing values. Run these commands
   from this Android project folder:

   ```powershell
   $env:WINDOW_MEASURE_KEYSTORE = "$env:USERPROFILE\window-measure-release.jks"
   $env:WINDOW_MEASURE_KEY_ALIAS = "windowmeasure"
   function Set-SecretEnvironmentVariable($name, $prompt) {
     $secure = Read-Host $prompt -AsSecureString
     $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
     try {
       [Environment]::SetEnvironmentVariable(
         $name,
         [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),
         "Process"
       )
     } finally {
       [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
     }
   }
   Set-SecretEnvironmentVariable "WINDOW_MEASURE_STORE_PASSWORD" "Keystore password"
   Set-SecretEnvironmentVariable "WINDOW_MEASURE_KEY_PASSWORD" "Key password"
   ```

3. Close Android Studio if it is already open, then launch it from that same
   PowerShell session so it inherits the environment:

   ```powershell
   & "$env:ProgramFiles\Android\Android Studio\bin\studio64.exe" `
     "$PWD"
   ```

4. In Android Studio, select **Build > Generate Signed Bundle / APK...**,
   choose **APK**, select the release variant, then finish the wizard. The APK
   is written to `app\build\outputs\apk\release\app-release.apk`.

The same environment variables are used by the Gradle `assembleRelease` task.
Do not commit the keystore or share its passwords. Losing the keystore means
you cannot publish updates signed with the same app identity.

## Build environment

Android Studio must have a compatible JDK and Android SDK installed. This
workspace environment currently has no Java, Gradle, or Android SDK command-line
tools, so it cannot produce or validate an APK here.
