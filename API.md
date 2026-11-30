# Backend API additions

All endpoints below use the existing JSON API and bearer-token authentication. A parent account is associated with its child through the existing `Child.parent` relationship; child-specific endpoints resolve that relationship from the authenticated user and do not accept a client-selected child ID.

## Parent onboarding and profile

### `GET /api/auth/me`

- **Authentication:** Required; parent or admin.
- **Request body:** None.
- **Response:** Existing `user` and `child` profile objects. The `user` object now also contains:

  ```json
  {
    "preferredLanguage": "English",
    "learnerAge": 8,
    "dailyGoalMinutes": 15,
    "previousLearningExperience": "beginner",
    "onboardingCompleted": false
  }
  ```

  Parent language and age fall back to the existing child profile for older accounts. Legacy daily-goal values outside the supported choices are presented as the default 15-minute goal.
- **Errors:** `401` for missing/invalid authentication; `500` if the profile cannot be retrieved.

### `PATCH /api/auth/onboarding`

- **Authentication:** Required; parent accounts (`role: "user"`).
- **Request body:** Any non-empty subset of the following fields:

  ```json
  {
    "preferredLanguage": "Marathi",
    "learnerAge": 8,
    "dailyGoalMinutes": 15,
    "previousLearningExperience": "some familiarity",
    "onboardingCompleted": false
  }
  ```

  Supported languages are `English`, `Hindi`, and `Marathi`, matching the TTS implementation. Daily goals are `5`, `10`, `15`, `20`, or `30`. Experience values are `beginner`, `some familiarity`, `knows basics`, and `learned previously`. Updates are partial and may be sent repeatedly. `onboardingCompleted: true` succeeds once the merged saved preferences are complete, so preferences may be submitted incrementally and completion can be resumed later. New registrations remain incomplete.
- **Response:** `200` with `{ "message": "...", "user": { ...saved preferences } }`. When learner age or language changes, the existing child profile fields are synchronized for compatibility with current child APIs.
- **Errors:** `400` for unsupported fields/values or incomplete completion; `401` for missing/invalid authentication; `403` for non-parent roles; `404` if the authenticated user no longer exists; `500` for persistence failures.

## Multilingual lesson content

Lesson documents retain their existing English `title`, `description`, and per-item `explanation` fields. Optional `translations.hi` and `translations.mr` objects may provide localized lesson titles/descriptions and per-item explanations:

```json
{
  "title": "Grade 1 Alphabets",
  "description": "English Grade 1 letters",
  "translations": {
    "hi": {
      "title": "अंग्रेज़ी वर्णमाला",
      "description": "अंग्रेज़ी ग्रेड 1 के अक्षर"
    },
    "mr": {
      "title": "इंग्रजी वर्णमाला",
      "description": "इंग्रजी ग्रेड १ मधील अक्षरे"
    }
  },
  "content": [
    {
      "character": "A",
      "braillePattern": [1],
      "explanation": "Grade 1 Braille letter A uses dot 1.",
      "translations": {
        "hi": { "explanation": "अंग्रेज़ी ग्रेड 1 ब्रेल में A के लिए बिंदु 1 उभरा होता है।" },
        "mr": { "explanation": "इंग्रजी ग्रेड १ ब्रेलमध्ये A साठी बिंदू १ उंच असतो." }
      }
    }
  ]
}
```

Translations are optional for backward compatibility. The Learn frontend uses the selected profile language when a translation is present, then falls back to the existing English explanation and its safe generated copy. Localized content changes learner-facing text only; lesson item identity and Grade 1 English Braille patterns remain unchanged.

## Learning sessions and dashboard

Session durations must be measured only while the learner is actively using a learning module. The client must pause its active-time accumulator when a learning screen is inactive, the app is backgrounded, or the learner is idle. Dashboard/profile time must never be submitted as a learning session. The server validates the submitted duration against the wall-clock interval, but cannot independently observe client interaction or background state.

### `POST /api/children/me/sessions`

- **Authentication:** Required; parent account.
- **Request body:**

  ```json
  {
    "idempotencyKey": "device-session-unique-id",
    "startedAt": "2026-11-27T10:00:00.000Z",
    "endedAt": "2026-11-27T10:05:00.000Z",
    "activeDurationSeconds": 270,
    "timezone": "Asia/Kolkata",
    "moduleId": "alphabets"
  }
  ```

  `moduleId` must be one of `prologue`, `alphabets`, `numbers`, `small_words`, `math_symbols`, `punctuation`, `grade2_words`, or `practice`. `practice` is for active test-taking and exercises; it is not a Learn module. `timezone` must be a valid IANA timezone. The server derives and stores `localDate` from `startedAt` in that timezone. Sessions crossing a local calendar midnight must be split by the client and submitted separately. `activeDurationSeconds` must be an integer from 1 through 7200 and cannot exceed the elapsed timestamp interval.
- **Response:** `201` with `{ "message": "...", "duplicate": false, "session": { ... } }`. Repeating the same key and payload returns `200` with `duplicate: true`; reusing a key for different session data returns `409`.
- **Errors:** `400` for invalid timestamps, timezone, duration, module ID, or idempotency key; `401` for missing/invalid authentication; `403` for non-parent roles or an Alphabet/Numbers module that is still locked; `404` if the authenticated parent has no child profile; `409` for an idempotency-key collision; `500` for persistence failures.

### `GET /api/children/me/dashboard?timezone=Asia%2FKolkata`

- **Authentication:** Required; parent account.
- **Request body:** None. A valid IANA `timezone` query parameter is required so the server can determine today's local calendar date.
- **Response:** `200` with a `dashboard` object containing:

  ```json
  {
    "localDate": "2026-11-27",
    "timezone": "Asia/Kolkata",
    "todayLearningSeconds": 270,
    "todayLearningMinutes": 4,
    "dailyGoalMinutes": 15,
    "remainingSeconds": 630,
    "remainingMinutes": 11,
    "goalCompletionPercentage": 30,
    "currentStreak": 2,
    "longestStreak": 4,
    "lastActivityDate": "2026-11-27",
    "learningProgress": {
      "completedItems": [],
      "completedModules": [],
      "unlockedModules": [
        "prologue",
        "small_words",
        "math_symbols",
        "punctuation",
        "grade2_words"
      ],
      "modules": [
        { "id": "prologue", "completed": false, "unlocked": true },
        { "id": "alphabets", "completed": false, "unlocked": false },
        { "id": "numbers", "completed": false, "unlocked": false },
        { "id": "small_words", "completed": false, "unlocked": true },
        { "id": "math_symbols", "completed": false, "unlocked": true },
        { "id": "punctuation", "completed": false, "unlocked": true },
        { "id": "grade2_words", "completed": false, "unlocked": true }
      ]
    }
  }
  ```

  Learning time is summed from persisted sessions matching both the requested timezone and its server-derived local date. Progress comes from the existing child `completedItems` plus persisted module completion. Goal percentage is capped at 100.
- **Errors:** `400` for a missing/invalid timezone; `401` for missing/invalid authentication; `403` for non-parent roles; `404` if no child profile exists; `500` for aggregation failures.

## Module progress

### `GET /api/children/me/progress`

- **Authentication:** Required; parent account.
- **Request body:** None.
- **Response:** The existing child progress fields plus `completedModules`, `unlockedModules`, and `modules` status objects. The Prologue is always unlocked. Alphabet and Numbers are locked until the Prologue has been explicitly completed.
- **Errors:** `401` for missing/invalid authentication; `403` for non-parent roles; `404` if no child profile exists; `500` if progress cannot be retrieved.

### `POST /api/children/me/progress/complete`

- **Authentication:** Required; parent account.
- **Request body:** `{ "itemIdentifier": "lesson-id_A" }`.
- **Response:** `200` with `{ "message": "...", "itemIdentifier": "...", "isCompleted": true, "completedItems": [...], "prologueCompleted": false, "completedModules": [...], "unlockedModules": [...], "modules": [...] }`. Repeating the request is safe and does not create duplicate progress entries.
- **Errors:** `400` for a blank or overlong identifier; `401` for missing/invalid authentication; `403` for non-parent roles; `404` if no child profile exists; `500` for persistence failures.

### `POST /api/children/me/progress/modules/complete`

- **Authentication:** Required; parent account.
- **Request body:**

  ```json
  { "moduleId": "prologue" }
  ```

  Accepts the existing frontend module IDs. Prologue completion requires all three fixed frontend Prologue items (`prologue_tactile_sensitivity`, `prologue_grid_introduction`, `prologue_how_to_read`) to be present in the authenticated child's existing `completedItems`. Opening a module does not record completion. Alphabet and Numbers cannot be marked complete before Prologue completion. Other module completion is explicit and idempotent.
- **Response:** `200` with `{ "message": "Module completion recorded.", "progress": { ... } }`.
- **Errors:** `400` for an unsupported module ID; `401` for missing/invalid authentication; `403` for non-parent roles or a locked Alphabet/Numbers module; `404` if no child profile exists; `409` if Prologue items are incomplete; `500` for persistence failures.

## Streak and date rules

- A session qualifies for a streak day when that single session has at least 60 active seconds. Multiple qualifying sessions on the same local date count as one day.
- Current and longest streaks are recomputed from unique qualifying session dates. A missing calendar date separates streak runs; longest streak is preserved on the child record.
- The dashboard reports an effective current streak of zero once the last qualifying day is more than one local calendar day behind today. Merely fetching a profile or opening the app never changes streaks.
- Learning-session idempotency is enforced by a unique database index on `(child, idempotencyKey)`.

## Mobile learning-session behavior

- The frontend records sessions only while a Learn module item or an active Practice test is open. Dashboard, module-grid, profile, and result screens are excluded.
- Touch interaction refreshes a 60-second inactivity window. Time after that window is excluded; moving the app to the background or leaving the learning view closes the current segment.
- Active segments are submitted at most every 60 seconds so a continuous qualifying session can reach the backend's one-minute streak threshold. Pending submissions are stored in AsyncStorage and retried with their original idempotency keys when connectivity returns.
- A segment is split at the learner's local midnight before submission. The client sends its IANA timezone; the server remains authoritative for local-date derivation and streak qualification.
- An individual Learn item is marked complete through `POST /api/children/me/progress/complete`, an idempotent `$addToSet` update. The older `/progress/toggle` endpoint remains available for explicit user toggles.

## Learn hardware sequence

- Prologue is the three guided tactile-familiarization activities whose persisted item IDs are `prologue_tactile_sensitivity`, `prologue_grid_introduction`, and `prologue_how_to_read`. Backend completion requires all three IDs; visiting the module does not unlock Alphabet or Numbers.
- The Grade 1 Numbers module presents digits 0–9 using the Braille patterns for letters J and A–I, respectively. A number is sent to the ESP32 as two ordered, separate characteristic writes: the numeric indicator dots 3, 4, 5, and 6 (`0x3C`), then the corresponding A–J digit cell. Both use the existing BLE service, Base64 encoding, characteristic, and serialized write queue.
- This workspace does not contain ESP32 firmware source. Device/servo response to these raw pattern bytes must be verified against the deployed firmware and physical hardware.
