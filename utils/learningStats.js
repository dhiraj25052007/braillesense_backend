const SUPPORTED_LANGUAGES = ["English", "Hindi", "Marathi"];

const EXPERIENCE_LEVELS = [
  "beginner",
  "some familiarity",
  "knows basics",
  "learned previously",
];

const LEGACY_EXPERIENCE_LEVELS = [
  "Complete beginner",
  "Some familiarity with Braille",
  "Already knows the basics",
  "Has learned Braille previously",
];

const LEGACY_EXPERIENCE_MAP = {
  "Complete beginner": "beginner",
  "Some familiarity with Braille": "some familiarity",
  "Already knows the basics": "knows basics",
  "Has learned Braille previously": "learned previously",
};

const ALLOWED_DAILY_GOALS = [5, 10, 15, 20, 30];
const DEFAULT_DAILY_GOAL_MINUTES = 15;
const MODULE_IDS = [
  "prologue",
  "alphabets",
  "numbers",
  "small_words",
  "math_symbols",
  "punctuation",
  "grade2_words",
];
const SESSION_MODULE_IDS = [...MODULE_IDS, "practice"];
const REQUIRED_PROLOGUE_ITEMS = [
  "prologue_tactile_sensitivity",
  "prologue_grid_introduction",
  "prologue_how_to_read",
];
const MIN_STREAK_QUALIFYING_SECONDS = 60;
const MAX_SESSION_SECONDS = 7200;

class LearningSessionValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "LearningSessionValidationError";
    this.statusCode = 400;
  }
}

function isValidLocalDate(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }

  const [year, month, day] = dateStr.split("-").map(Number);
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function localDateOrdinal(dateStr) {
  if (!isValidLocalDate(dateStr)) {
    return null;
  }
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return Math.floor(date.getTime() / 86400000);
}

function diffCalendarDays(fromDateStr, toDateStr) {
  const from = localDateOrdinal(fromDateStr);
  const to = localDateOrdinal(toDateStr);
  return from === null || to === null ? null : to - from;
}

function isValidTimeZone(timeZone) {
  if (typeof timeZone !== "string" || !timeZone.trim()) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format();
    return true;
  } catch {
    return false;
  }
}

function getLocalDate(date, timeZone) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new LearningSessionValidationError("A valid timestamp is required.");
  }
  if (!isValidTimeZone(timeZone)) {
    throw new LearningSessionValidationError(
      "timezone must be a valid IANA timezone identifier."
    );
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function parseIsoTimestamp(value, fieldName) {
  const match =
    typeof value === "string" &&
    value.match(
      /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-](\d{2}):(\d{2}))$/
    );
  if (!match) {
    throw new LearningSessionValidationError(
      `${fieldName} must be an ISO 8601 timestamp with a timezone.`
    );
  }

  if (
    !isValidLocalDate(match[1]) ||
    Number(match[2]) > 23 ||
    Number(match[3]) > 59 ||
    Number(match[4]) > 59 ||
    Number(match[5] || 0) > 23 ||
    Number(match[6] || 0) > 59
  ) {
    throw new LearningSessionValidationError(`${fieldName} must be valid.`);
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new LearningSessionValidationError(`${fieldName} must be valid.`);
  }
  return parsed;
}

function validateLearningSessionInput(payload, now = new Date()) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new LearningSessionValidationError("A session request body is required.");
  }

  const { idempotencyKey, startedAt, endedAt, activeDurationSeconds, timezone, moduleId } =
    payload;

  if (
    typeof idempotencyKey !== "string" ||
    !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)
  ) {
    throw new LearningSessionValidationError(
      "idempotencyKey must contain 8–128 letters, numbers, dots, underscores, colons, or hyphens."
    );
  }

  if (!SESSION_MODULE_IDS.includes(moduleId)) {
    throw new LearningSessionValidationError(
      `moduleId must be one of: ${SESSION_MODULE_IDS.join(", ")}.`
    );
  }

  if (
    !Number.isInteger(activeDurationSeconds) ||
    activeDurationSeconds < 1 ||
    activeDurationSeconds > MAX_SESSION_SECONDS
  ) {
    throw new LearningSessionValidationError(
      `activeDurationSeconds must be a whole number between 1 and ${MAX_SESSION_SECONDS}.`
    );
  }

  if (!isValidTimeZone(timezone)) {
    throw new LearningSessionValidationError(
      "timezone must be a valid IANA timezone identifier."
    );
  }

  const start = parseIsoTimestamp(startedAt, "startedAt");
  const end = parseIsoTimestamp(endedAt, "endedAt");
  const elapsedSeconds = (end.getTime() - start.getTime()) / 1000;

  if (elapsedSeconds <= 0) {
    throw new LearningSessionValidationError(
      "endedAt must be later than startedAt."
    );
  }
  if (activeDurationSeconds > elapsedSeconds) {
    throw new LearningSessionValidationError(
      "activeDurationSeconds cannot exceed the elapsed session duration."
    );
  }
  if (end.getTime() > now.getTime() + 5 * 60 * 1000) {
    throw new LearningSessionValidationError(
      "endedAt cannot be more than five minutes in the future."
    );
  }

  const localDate = getLocalDate(start, timezone);
  if (getLocalDate(end, timezone) !== localDate) {
    throw new LearningSessionValidationError(
      "Sessions cannot cross a local calendar day; submit separate sessions for each day."
    );
  }

  return {
    idempotencyKey,
    startedAt: start,
    endedAt: end,
    activeDurationSeconds,
    timezone,
    localDate,
    moduleId,
  };
}

function calculateStreaks(qualifyingDates = []) {
  const dates = Array.from(
    new Set(qualifyingDates.filter((date) => isValidLocalDate(date)))
  ).sort();

  if (!dates.length) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      lastActivityDate: null,
      lastStreakUpdateDate: null,
    };
  }

  let longestStreak = 1;
  let runLength = 1;
  let previousDate = dates[0];

  for (let index = 1; index < dates.length; index += 1) {
    const date = dates[index];
    if (diffCalendarDays(previousDate, date) === 1) {
      runLength += 1;
    } else {
      runLength = 1;
    }
    longestStreak = Math.max(longestStreak, runLength);
    previousDate = date;
  }

  return {
    currentStreak: runLength,
    longestStreak,
    lastActivityDate: dates[dates.length - 1],
    lastStreakUpdateDate: dates[dates.length - 1],
  };
}

function getEffectiveCurrentStreak(currentStreak, lastActivityDate, todayDate) {
  if (!Number.isInteger(Number(currentStreak)) || Number(currentStreak) < 1) {
    return 0;
  }
  const daysSinceActivity = diffCalendarDays(lastActivityDate, todayDate);
  if (daysSinceActivity === null || daysSinceActivity > 1 || daysSinceActivity < 0) {
    return 0;
  }
  return Number(currentStreak);
}

function hasCompletedAllPrologue(completedItems = []) {
  if (!Array.isArray(completedItems)) {
    return false;
  }
  const completed = new Set(completedItems.map((item) => String(item).trim()));
  return REQUIRED_PROLOGUE_ITEMS.every((itemId) => completed.has(itemId));
}

function getModuleProgress(childDoc) {
  const completed = new Set(
    Array.isArray(childDoc?.completedModules)
      ? childDoc.completedModules.filter((id) => id !== "prologue")
      : []
  );
  const prologueCompleted = Boolean(childDoc?.prologueCompleted);
  if (prologueCompleted) {
    completed.add("prologue");
  }

  const unlocked = MODULE_IDS.filter(
    (moduleId) =>
      moduleId === "prologue" ||
      !["alphabets", "numbers"].includes(moduleId) ||
      prologueCompleted
  );

  return {
    completedModules: Array.from(completed),
    unlockedModules: unlocked,
    moduleProgress: Array.isArray(childDoc?.moduleProgress)
      ? childDoc.moduleProgress.map((progress) => ({
          moduleId: progress.moduleId,
          currentIndex: Number.isInteger(progress.currentIndex)
            ? progress.currentIndex
            : 0,
          currentItemId: progress.currentItemId || null,
          completed: Boolean(progress.completed),
          lastUpdatedAt: progress.lastUpdatedAt
            ? new Date(progress.lastUpdatedAt).toISOString()
            : null,
          checkpoint: progress.checkpoint
            ? {
                batchId: progress.checkpoint.batchId || null,
                itemIds: progress.checkpoint.itemIds || [],
                questionOrder: progress.checkpoint.questionOrder || [],
                currentQuestionIndex: Number.isInteger(
                  progress.checkpoint.currentQuestionIndex
                )
                  ? progress.checkpoint.currentQuestionIndex
                  : 0,
                answers: Array.isArray(progress.checkpoint.answers)
                  ? progress.checkpoint.answers.map((answer) => ({
                      questionId: answer.questionId,
                      itemId: answer.itemId,
                      status: answer.status,
                    }))
                  : [],
                completed: Boolean(progress.checkpoint.completed),
                introductionShown: Boolean(progress.checkpoint.introductionShown),
                lastUpdatedAt: progress.checkpoint.lastUpdatedAt
                  ? new Date(progress.checkpoint.lastUpdatedAt).toISOString()
                  : null,
              }
            : null,
        }))
      : [],
    modules: MODULE_IDS.map((id) => ({
      id,
      completed: completed.has(id),
      unlocked: unlocked.includes(id),
    })),
  };
}

function getDashboardMetrics({
  child,
  localDate,
  timezone,
  todayLearningSeconds,
  dailyGoalMinutes,
}) {
  const goal = Number.isInteger(dailyGoalMinutes) &&
    ALLOWED_DAILY_GOALS.includes(dailyGoalMinutes)
    ? dailyGoalMinutes
    : DEFAULT_DAILY_GOAL_MINUTES;
  const seconds = Math.max(0, Number(todayLearningSeconds) || 0);
  const remainingSeconds = Math.max(0, goal * 60 - seconds);
  const progress = getModuleProgress(child);

  return {
    localDate,
    timezone,
    todayLearningSeconds: seconds,
    todayLearningMinutes: Math.floor(seconds / 60),
    dailyGoalMinutes: goal,
    remainingSeconds,
    remainingMinutes: Math.ceil(remainingSeconds / 60),
    goalCompletionPercentage: Math.min(
      100,
      Math.round((seconds / (goal * 60)) * 100)
    ),
    currentStreak: getEffectiveCurrentStreak(
      child?.currentStreak,
      child?.lastActivityDate,
      localDate
    ),
    longestStreak: Number(child?.longestStreak) || 0,
    lastActivityDate: child?.lastActivityDate || null,
    learningProgress: {
      completedItems: Array.isArray(child?.completedItems)
        ? child.completedItems
        : [],
      ...progress,
    },
  };
}

module.exports = {
  SUPPORTED_LANGUAGES,
  EXPERIENCE_LEVELS,
  LEGACY_EXPERIENCE_LEVELS,
  LEGACY_EXPERIENCE_MAP,
  ALLOWED_DAILY_GOALS,
  DEFAULT_DAILY_GOAL_MINUTES,
  MODULE_IDS,
  SESSION_MODULE_IDS,
  REQUIRED_PROLOGUE_ITEMS,
  MIN_STREAK_QUALIFYING_SECONDS,
  MAX_SESSION_SECONDS,
  LearningSessionValidationError,
  isValidLocalDate,
  diffCalendarDays,
  isValidTimeZone,
  getLocalDate,
  validateLearningSessionInput,
  calculateStreaks,
  getEffectiveCurrentStreak,
  hasCompletedAllPrologue,
  getModuleProgress,
  getDashboardMetrics,
};
