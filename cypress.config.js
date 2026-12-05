const { defineConfig } = require("cypress");

const apiBaseUrl =
  process.env.CYPRESS_API_BASE_URL ||
  "https://northwind-test-platform.vercel.app/api/v1";

module.exports = defineConfig({
  projectId: "usrbw9",
  video: false,
  expose: {
    apiBaseUrl: apiBaseUrl.replace(/\/+$/, ""),
  },
  e2e: {
    specPattern: "cypress/e2e/**/*.cy.js",
    supportFile: false,
    setupNodeEvents(on, config) {
      config.env.apiEmail = process.env.CYPRESS_API_EMAIL;
      config.env.apiPassword = process.env.CYPRESS_API_PASSWORD;
      return config;
    },
  },
});
