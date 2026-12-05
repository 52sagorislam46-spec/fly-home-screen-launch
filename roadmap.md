# Current user-requested work

- [x] Add the Fly Capacitor Android project with app ID `com.fly.social`, app name, icon, and splash screen.
- [x] Add GitHub Actions automation that builds a downloadable debug APK on pushes to `main` and on manual runs.
- [x] Align the Android Gradle SDK and GitHub Actions platform with the currently published Android API 36.
- [ ] Verify the generated APK in GitHub Actions after the project changes reach the user's GitHub repository and the workflow completes.
- [ ] Install the APK and verify launcher and notification appearance on the user's Android phone; current notifications use web push, so native Android notification branding is unverified.
- [x] Keep offline caching/support deferred until after the APK is installed and tested.
