(function (root, factory) {
  const engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  else root.CadenceRuleEngine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RULES = Object.freeze({
    workToWork: 90,
    workToMeal: 60,
    mealToWork: 90,
    quietStartHour: 22,
    quietEndHour: 6
  });

  function isQuietHours(now) {
    const hour = now.getHours();
    return hour >= RULES.quietStartHour || hour < RULES.quietEndHour;
  }

  function nextOpening(now) {
    const opening = new Date(now);
    if (now.getHours() >= RULES.quietStartHour) opening.setDate(opening.getDate() + 1);
    opening.setHours(RULES.quietEndHour, 0, 0, 0);
    return opening.getTime();
  }

  return Object.freeze({ RULES, isQuietHours, nextOpening });
});
