const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");

const User = require("../models/User");
const LearningSession = require("../models/LearningSession");
const {
  ALLOWED_DAILY_GOALS,
  EXPERIENCE_LEVELS,
  MODULE_IDS,
  SESSION_MODULE_IDS,
  REQUIRED_PROLOGUE_ITEMS,
  calculateStreaks,
  getEffectiveCurrentStreak,
  getLocalDate,
  getModuleProgress,
  validateLearningSessionInput,
} = require("../utils/learningStats");
const {
  validateOnboardingUpdates,
  getOnboardingProfile,
} = require("../utils/onboarding");

test("new users retain incomplete onboarding defaults and supported languages", async () => {
  const user = new User({
    name: "Parent",
    email: "parent@example.test",
    password: "password123",
    preferredLanguage: "Marathi",
    learnerAge: 8,
  });

  await user.validate();
  assert.equal(user.onboardingCompleted, false);
  assert.equal(user.dailyGoalMinutes, 15);
  assert.equal(user.preferredLanguage, "Marathi");
});

test("user and session schemas enforce allowed goals and persistent-session indexes", async () => {
  const user = new User({
    name: "Parent",
    email: "goal@example.test",
    password: "password123",
    dailyGoalMinutes: 25,
  });
  await assert.rejects(user.validate(), /Daily goal must be/);

  const session = new LearningSession({
    child: new mongoose.Types.ObjectId(),
    idempotencyKey: "schema-session",
    startedAt: "2025-03-01T10:00:00.000Z",
    endedAt: "2025-03-01T10:01:00.000Z",
    activeDurationSeconds: 60,
    localDate: "2025-03-01",
    timezone: "UTC",
    moduleId: "prologue",
  });
  await session.validate();
  assert.ok(
    LearningSession.schema.indexes().some(
      ([index, options]) =>
        index.child === 1 &&
        index.idempotencyKey === 1 &&
        options.unique === true
    )
  );
});

test("onboarding accepts incremental updates and rejects unsupported values", () => {
  assert.deepEqual(
    validateOnboardingUpdates({ learnerAge: 9 }),
    { learnerAge: 9 }
  );
  assert.deepEqual(
    validateOnboardingUpdates({
      preferredLanguage: "Hindi",
      dailyGoalMinutes: 20,
      previousLearningExperience: "some familiarity",
    }),
    {
      preferredLanguage: "Hindi",
      dailyGoalMinutes: 20,
      previousLearningExperience: "some familiarity",
    }
  );
  assert.throws(
    () => validateOnboardingUpdates({ dailyGoalMinutes: 25 }),
    /dailyGoalMinutes/
  );
  assert.throws(
    () => validateOnboardingUpdates({ preferredLanguage: "Tamil" }),
    /preferredLanguage/
  );
  assert.throws(
    () =>
      validateOnboardingUpdates({
        previousLearningExperience: "complete beginner",
      }),
    /previousLearningExperience/
  );
  assert.deepEqual(ALLOWED_DAILY_GOALS, [5, 10, 15, 20, 30]);
  assert.equal(EXPERIENCE_LEVELS.length, 4);
});

test("saved onboarding profile includes existing child preferences for old accounts", () => {
  const profile = getOnboardingProfile(
    { dailyGoalMinutes: 60, onboardingCompleted: false },
    { preferredLanguage: "Hindi", age: 7 }
  );
  assert.equal(profile.preferredLanguage, "Hindi");
  assert.equal(profile.learnerAge, 7);
  assert.equal(profile.dailyGoalMinutes, 15);
  assert.equal(profile.onboardingCompleted, false);
});

test("session validation derives the local date and rejects invalid durations and day crossings", () => {
  const now = new Date("2025-03-02T00:00:00.000Z");
  const session = validateLearningSessionInput(
    {
      idempotencyKey: "client-session-1",
      startedAt: "2025-03-01T18:40:00.000Z",
      endedAt: "2025-03-01T18:42:00.000Z",
      activeDurationSeconds: 100,
      timezone: "Asia/Kolkata",
      moduleId: "prologue",
    },
    now
  );
  assert.equal(session.localDate, "2025-03-02");
  assert.equal(getLocalDate(session.startedAt, session.timezone), "2025-03-02");

  assert.throws(
    () =>
      validateLearningSessionInput(
        {
          idempotencyKey: "invalid-session",
          startedAt: "2025-03-01T18:40:00.000Z",
          endedAt: "2025-03-01T18:42:00.000Z",
          activeDurationSeconds: 121,
          timezone: "Asia/Kolkata",
          moduleId: "prologue",
        },
        now
      ),
    /cannot exceed/
  );
  assert.throws(
    () =>
      validateLearningSessionInput(
        {
          idempotencyKey: "cross-day-session",
          startedAt: "2025-03-01T18:29:00.000Z",
          endedAt: "2025-03-01T18:31:00.000Z",
          activeDurationSeconds: 60,
          timezone: "Asia/Kolkata",
          moduleId: "alphabets",
        },
        now
      ),
    /cannot cross a local calendar day/
  );
  assert.throws(
    () =>
      validateLearningSessionInput(
        {
          idempotencyKey: "invalid-timezone",
          startedAt: "2025-03-01T18:40:00.000Z",
          endedAt: "2025-03-01T18:42:00.000Z",
          activeDurationSeconds: 60,
          timezone: "Not/A_Timezone",
          moduleId: "alphabets",
        },
        now
      ),
    /IANA timezone/
  );
  assert.throws(
    () =>
      validateLearningSessionInput(
        {
          idempotencyKey: "invalid-calendar",
          startedAt: "2025-02-31T18:40:00.000Z",
          endedAt: "2025-03-01T18:42:00.000Z",
          activeDurationSeconds: 60,
          timezone: "UTC",
          moduleId: "prologue",
        },
        now
      ),
    /startedAt must be valid/
  );
});

test("streak calculation deduplicates same-day activity and resets after a missed day", () => {
  const streaks = calculateStreaks([
    "2025-03-01",
    "2025-03-02",
    "2025-03-02",
    "2025-03-04",
    "2025-03-05",
    "bad-date",
  ]);
  assert.equal(streaks.currentStreak, 2);
  assert.equal(streaks.longestStreak, 2);
  assert.equal(streaks.lastActivityDate, "2025-03-05");
  assert.equal(
    getEffectiveCurrentStreak(2, "2025-03-05", "2025-03-07"),
    0
  );
});

test("longest streak is retained across later shorter runs", () => {
  const streaks = calculateStreaks([
    "2025-03-01",
    "2025-03-02",
    "2025-03-03",
    "2025-03-04",
    "2025-03-10",
  ]);
  assert.equal(streaks.currentStreak, 1);
  assert.equal(streaks.longestStreak, 4);
});

test("Prologue is initially unlocked and the frontend module IDs are recognized", () => {
  assert.deepEqual(MODULE_IDS, [
    "prologue",
    "alphabets",
    "numbers",
    "small_words",
    "math_symbols",
    "punctuation",
    "grade2_words",
  ]);
  assert.deepEqual(REQUIRED_PROLOGUE_ITEMS, [
    "prologue_tactile_sensitivity",
    "prologue_grid_introduction",
    "prologue_how_to_read",
  ]);

  const initial = getModuleProgress({ completedItems: [], completedModules: [] });
  assert.deepEqual(initial.unlockedModules, [
    "prologue",
    "small_words",
    "math_symbols",
    "punctuation",
    "grade2_words",
  ]);
  assert.equal(
    getModuleProgress({ completedModules: ["prologue"] }).modules[0].completed,
    false
  );
  assert.equal(
    getModuleProgress({ prologueCompleted: true }).unlockedModules.includes(
      "alphabets"
    ),
    true
  );
  assert.equal(
    getModuleProgress({ prologueCompleted: true }).unlockedModules.includes(
      "numbers"
    ),
    true
  );
});

test("practice is a valid learning-session type without becoming a Learn module", async () => {
  assert.ok(SESSION_MODULE_IDS.includes("practice"));
  assert.ok(!MODULE_IDS.includes("practice"));
  const session = validateLearningSessionInput(
    {
      idempotencyKey: "practice-session-1",
      startedAt: "2025-03-01T10:00:00.000Z",
      endedAt: "2025-03-01T10:01:00.000Z",
      activeDurationSeconds: 30,
      timezone: "UTC",
      moduleId: "practice",
    },
    new Date("2025-03-01T10:02:00.000Z")
  );
  assert.equal(session.moduleId, "practice");
  const persistedPracticeSession = new LearningSession({
    child: new mongoose.Types.ObjectId(),
    idempotencyKey: "persisted-practice-session",
    startedAt: "2025-03-01T10:00:00.000Z",
    endedAt: "2025-03-01T10:01:00.000Z",
    activeDurationSeconds: 60,
    localDate: "2025-03-01",
    timezone: "UTC",
    moduleId: session.moduleId,
  });
  await persistedPracticeSession.validate();
});
