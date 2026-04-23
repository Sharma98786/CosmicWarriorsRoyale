const CONFIG = {
  playerCount: 30,
  zoneShrinkInterval: 60000,
  initialZoneRadius: 500,
  weaponDamageBasic: 10,
  weaponDamageEvolved: 50,
  shieldDuration: 15000,
  speedBoostDuration: 20000,
  shardsRequiredForPowerup: 5
};

if (typeof window !== "undefined") {
  window.CONFIG = CONFIG;
}

export default CONFIG;
