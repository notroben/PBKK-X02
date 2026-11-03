/**
 * Settings for a test file that wants a different booking window from the defaults of 1 and 365.
 * Nest reads the settings once, when `AppModule` is first loaded, so such a file imports this one
 * before anything that loads the application. (Jest gives every test file its own copy of the
 * environment, so the other files never see these values.)
 */
process.env.MIN_LEAD_DAYS = '0';
process.env.MAX_HORIZON_DAYS = '30';

export {};
