/** What to do at each level (`AqiCategory.level`), as far as the air goes: whether it's a day to be outside, the air doesn't know. A file of its own, so Daily's line about the air comes without it. */
export const AQI_ADVICE = [
  "Air quality is satisfactory.",
  "Unusually sensitive people should consider reducing prolonged or heavy exertion.",
  "Sensitive groups (asthma, heart disease, children, older adults) should limit prolonged exertion.",
  "Everyone should reduce prolonged or heavy exertion; sensitive groups should avoid it.",
  "Health alert: everyone should avoid prolonged exertion outdoors.",
  "Emergency conditions. Remain indoors with filtered air.",
] as const;
