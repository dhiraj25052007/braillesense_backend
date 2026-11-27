const {
  SUPPORTED_LANGUAGES,
  EXPERIENCE_LEVELS,
  LEGACY_EXPERIENCE_MAP,
  ALLOWED_DAILY_GOALS,
  DEFAULT_DAILY_GOAL_MINUTES,
} = require("./learningStats");

const ONBOARDING_FIELDS = new Set([
  "preferredLanguage",
  "learnerAge",
  "dailyGoalMinutes",
  "previousLearningExperience",
  "onboardingCompleted",
]);

class OnboardingValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "OnboardingValidationError";
    this.statusCode = 400;
  }
}

function validateOnboardingUpdates(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new OnboardingValidationError("A request body is required.");
  }

  for (const key of Object.keys(body)) {
    if (!ONBOARDING_FIELDS.has(key)) {
      throw new OnboardingValidationError(`Unsupported onboarding field: ${key}.`);
    }
  }
  if (!Object.keys(body).length) {
    throw new OnboardingValidationError("Provide at least one onboarding field.");
  }

  const updates = {};

  if (body.preferredLanguage !== undefined) {
    if (!SUPPORTED_LANGUAGES.includes(body.preferredLanguage)) {
      throw new OnboardingValidationError(
        `preferredLanguage must be one of: ${SUPPORTED_LANGUAGES.join(", ")}.`
      );
    }
    updates.preferredLanguage = body.preferredLanguage;
  }

  if (body.learnerAge !== undefined) {
    if (
      !Number.isInteger(body.learnerAge) ||
      body.learnerAge < 1 ||
      body.learnerAge > 18
    ) {
      throw new OnboardingValidationError(
        "learnerAge must be a whole number between 1 and 18."
      );
    }
    updates.learnerAge = body.learnerAge;
  }

  if (body.dailyGoalMinutes !== undefined) {
    if (!ALLOWED_DAILY_GOALS.includes(body.dailyGoalMinutes)) {
      throw new OnboardingValidationError(
        `dailyGoalMinutes must be one of: ${ALLOWED_DAILY_GOALS.join(", ")}.`
      );
    }
    updates.dailyGoalMinutes = body.dailyGoalMinutes;
  }

  if (body.previousLearningExperience !== undefined) {
    if (!EXPERIENCE_LEVELS.includes(body.previousLearningExperience)) {
      throw new OnboardingValidationError(
        `previousLearningExperience must be one of: ${EXPERIENCE_LEVELS.join(", ")}.`
      );
    }
    updates.previousLearningExperience =
      body.previousLearningExperience;
  }

  if (body.onboardingCompleted !== undefined) {
    if (typeof body.onboardingCompleted !== "boolean") {
      throw new OnboardingValidationError(
        "onboardingCompleted must be a boolean."
      );
    }
    updates.onboardingCompleted = body.onboardingCompleted;
  }

  return updates;
}

function normalizeExperience(value) {
  return LEGACY_EXPERIENCE_MAP[value] || value;
}

function getOnboardingProfile(user, child) {
  const normalizedExperience = normalizeExperience(
    user.previousLearningExperience
  );
  return {
    preferredLanguage:
      child?.preferredLanguage || user.preferredLanguage || "English",
    learnerAge: child?.age || user.learnerAge || null,
    dailyGoalMinutes: ALLOWED_DAILY_GOALS.includes(
      Number(user.dailyGoalMinutes)
    )
      ? Number(user.dailyGoalMinutes)
      : DEFAULT_DAILY_GOAL_MINUTES,
    previousLearningExperience:
      normalizedExperience && EXPERIENCE_LEVELS.includes(normalizedExperience)
        ? normalizedExperience
        : "beginner",
    onboardingCompleted: Boolean(user.onboardingCompleted),
  };
}

module.exports = {
  OnboardingValidationError,
  validateOnboardingUpdates,
  normalizeExperience,
  getOnboardingProfile,
};
