// Assumption: Generates complete Postman Collection v2.1 for all flows specified in Vidhilikhit Vedic Astrology API specification, including hybrid AES-256-GCM encryption and Google OAuth checks.
const fs = require('fs');
const path = require('path');
const {
  getPreRequestScriptLines,
  getCollectionTestScriptLines,
} = require('./postmanCrypto');

const DECRYPTED_JSON_HELPER = 'var res = JSON.parse(pm.variables.get("_decryptedResponse") || pm.response.text());';

const collection = {
  info: {
    _postman_id: 'vidhilikhit-vedic-v2-collection',
    name: 'Vidhilikhit Vedic Astrology API (v1 + Google OAuth + AES-256)',
    description:
      'Complete Postman Collection v2.1 for Vidhilikhit Backend covering Health, Encryption Bootstrap, Email/Password Auth, Google OAuth, Profiles, Dashboard, Kundali, Matchmaking, Guidance, Reports, Bot, Locations, Numerology (including PDF), and 12-language i18n. Collection-level scripts automatically encrypt all /api/v1 requests (RSA-OAEP-256 + AES-256-GCM) and decrypt responses (viewable in Console and the Visualize tab).',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  event: [
    {
      listen: 'prerequest',
      script: {
        type: 'text/javascript',
        exec: getPreRequestScriptLines(),
      },
    },
    {
      listen: 'test',
      script: {
        type: 'text/javascript',
        exec: getCollectionTestScriptLines(),
      },
    },
  ],
  auth: {
    type: 'bearer',
    bearer: [
      {
        key: 'token',
        value: '{{token}}',
        type: 'string',
      },
    ],
  },
  item: [
    {
      name: 'Flow 0: Server Health & API Encryption Bootstrap',
      item: [
        {
          name: '0.1 Root Welcome',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                  'pm.test("Returns welcome message", function () { pm.expect(pm.response.json().message).to.be.a("string"); });',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'GET',
            header: [],
            url: {
              raw: '{{hostUrl}}/',
              host: ['{{hostUrl}}'],
              path: [''],
            },
            description: 'Checks root server welcome endpoint (unencrypted).',
          },
        },
        {
          name: '0.2 API Health Check',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                  DECRYPTED_JSON_HELPER,
                  'pm.test("API is healthy", function () { pm.expect(res.success).to.eql(true); });',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/health',
              host: ['{{baseUrl}}'],
              path: ['health'],
            },
            description: 'Checks /api/v1/health (encrypted envelope).',
          },
        },
        {
          name: '0.3 Get Encryption Public Key (RSA-OAEP-256)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                  'var res = pm.response.json();',
                  'pm.test("Returns AES-256-GCM + RSA-OAEP-256 public key", function () {',
                  '    pm.expect(res.success).to.eql(true);',
                  '    pm.expect(res.data.algorithm).to.eql("AES-256-GCM");',
                  '    pm.expect(res.data.keyWrapping).to.eql("RSA-OAEP-256");',
                  '    pm.expect(res.data.publicKey).to.include("BEGIN PUBLIC KEY");',
                  '});',
                  'if (res.data && res.data.publicKey) {',
                  '    pm.collectionVariables.set("_apiPublicKeyPem", res.data.publicKey);',
                  '    pm.collectionVariables.set("_apiPublicKeyUrl", pm.variables.replaceIn("{{baseUrl}}").replace(/\\/$/, "") + "/encryption/public-key");',
                  '}',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/encryption/public-key',
              host: ['{{baseUrl}}'],
              path: ['encryption', 'public-key'],
            },
            description: 'Bootstrap endpoint returning the SPKI RSA public key used to wrap per-request AES-256-GCM keys.',
          },
        },
      ],
    },
    {
      name: 'Flow 1: Authentication & User Setup',
      item: [
        {
          name: '1.1 Register User',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 201 or 200", function () { pm.expect([200, 201]).to.include(pm.response.code); });',
                  'if (pm.response.code === 201 || pm.response.code === 200) {',
                  '    ' + DECRYPTED_JSON_HELPER,
                  '    pm.test("Registration succeeded", function () { pm.expect(res.success).to.eql(true); });',
                  '    if (res.data && res.data.tokens && res.data.tokens.accessToken) {',
                  '        pm.environment.set("token", res.data.tokens.accessToken);',
                  '        console.log("Token stored successfully:", res.data.tokens.accessToken);',
                  '    }',
                  '    if (res.data && res.data.user && res.data.user.email) {',
                  '        pm.environment.set("userEmail", res.data.user.email);',
                  '    }',
                  '    if (res.data && res.data.user && res.data.user.activeProfileId) {',
                  '        pm.environment.set("profileId", res.data.user.activeProfileId);',
                  '    }',
                  '}',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  fullName: 'Aarav Mehta',
                  email: 'aarav_{{$timestamp}}@example.com',
                  password: 'Password@123',
                  gender: 'male',
                  dob: '1995-03-15',
                  tob: '10:30',
                  tobChoice: 'exact',
                  pob: 'Mumbai, Maharashtra, India',
                  latitude: 19.076,
                  longitude: 72.8777,
                  timeZone: 'Asia/Kolkata',
                  termsAccepted: true,
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/auth/register',
              host: ['{{baseUrl}}'],
              path: ['auth', 'register'],
            },
            description: 'Registers a new user with terms accepted, creates active profile, and auto-saves token, userEmail, and profileId in Postman environment.',
          },
        },
        {
          name: '1.2 Login User (Auto-stores token)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                  'if (pm.response.code === 200) {',
                  '    ' + DECRYPTED_JSON_HELPER,
                  '    pm.test("Login succeeded", function () { pm.expect(res.success).to.eql(true); });',
                  '    if (res.data && res.data.tokens && res.data.tokens.accessToken) {',
                  '        pm.environment.set("token", res.data.tokens.accessToken);',
                  '        console.log("Token stored successfully:", res.data.tokens.accessToken);',
                  '    }',
                  '    if (res.data && res.data.user && res.data.user.activeProfileId) {',
                  '        pm.environment.set("profileId", res.data.user.activeProfileId);',
                  '    }',
                  '}',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  email: '{{userEmail}}',
                  password: 'Password@123',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/auth/login',
              host: ['{{baseUrl}}'],
              path: ['auth', 'login'],
            },
            description: 'Authenticates user and returns JWT accessToken and refreshToken. The test script automatically stores the token in the environment.',
          },
        },
        {
          name: '1.3 Forgot Password',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                  'if (pm.response.code === 200) {',
                  '    ' + DECRYPTED_JSON_HELPER,
                  '    if (res.data && res.data.devDebug && res.data.devDebug.rawToken) {',
                  '        pm.environment.set("resetToken", res.data.devDebug.rawToken);',
                  '        console.log("Reset token stored from devDebug:", res.data.devDebug.rawToken);',
                  '    }',
                  '}',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  email: '{{userEmail}}',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/auth/forgot-password',
              host: ['{{baseUrl}}'],
              path: ['auth', 'forgot-password'],
            },
            description: 'Initiates password reset email flow and auto-stores devDebug.rawToken into resetToken in development mode.',
          },
        },
        {
          name: '1.4 Reset Password',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  token: '{{resetToken}}',
                  newPassword: 'NewSecurePassword@123',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/auth/reset-password',
              host: ['{{baseUrl}}'],
              path: ['auth', 'reset-password'],
            },
            description: 'Resets account password using single-use reset token.',
          },
        },
        {
          name: '1.5 Get Current User (Me)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                  DECRYPTED_JSON_HELPER,
                  'pm.test("Returns authenticated user", function () { pm.expect(res.success).to.eql(true); pm.expect(res.data.user).to.be.an("object"); });',
                ],
              },
            },
          ],
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/auth/me',
              host: ['{{baseUrl}}'],
              path: ['auth', 'me'],
            },
            description: 'Fetches authenticated user information and active profile ID.',
          },
        },
        {
          name: '1.6 Google OAuth Login (React Native - Plain JSON)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'var res = pm.response.json();',
                  'pm.test("Returns valid JSON response", function () { pm.expect(res).to.be.an("object"); });',
                  'if (pm.response.code === 200 && res.data && res.data.accessToken) {',
                  '    pm.environment.set("token", res.data.accessToken);',
                  '    if (res.data.user && res.data.user.activeProfileId) {',
                  '        pm.environment.set("profileId", res.data.user.activeProfileId);',
                  '    }',
                  '    pm.test("Google login succeeded", function () { pm.expect(res.success).to.eql(true); pm.expect(res.data.user.provider).to.eql("google"); });',
                  '} else {',
                  '    pm.test("Rejects missing/invalid googleIdToken safely (400 or 401)", function () { pm.expect([400, 401]).to.include(pm.response.code); });',
                  '}',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  idToken: '{{googleIdToken}}',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{hostUrl}}/api/auth/google',
              host: ['{{hostUrl}}'],
              path: ['api', 'auth', 'google'],
            },
            description: 'React Native Google Sign-In endpoint. Paste a real Google ID token into the googleIdToken environment variable to test 200 login; without a real token it verifies 400/401 rejection.',
          },
        },
        {
          name: '1.7 Google OAuth Login (Encrypted /api/v1)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  DECRYPTED_JSON_HELPER,
                  'if (pm.response.code === 200 && res.data && res.data.accessToken) {',
                  '    pm.environment.set("token", res.data.accessToken);',
                  '    if (res.data.user && res.data.user.activeProfileId) {',
                  '        pm.environment.set("profileId", res.data.user.activeProfileId);',
                  '    }',
                  '    pm.test("Encrypted Google login succeeded", function () { pm.expect(res.success).to.eql(true); });',
                  '} else {',
                  '    pm.test("Rejects missing/invalid googleIdToken safely (400 or 401)", function () { pm.expect([400, 401]).to.include(pm.response.code); });',
                  '}',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  idToken: '{{googleIdToken}}',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/auth/oauth/google/token',
              host: ['{{baseUrl}}'],
              path: ['auth', 'oauth', 'google', 'token'],
            },
            description: 'Encrypted /api/v1 Google ID token login endpoint (uses X-Encrypted-Key + AES-256-GCM envelope).',
          },
        },
        {
          name: '1.8 Google OAuth Authorization URL',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Responds with URL (200) or missing-secret config error (500)", function () { pm.expect([200, 500]).to.include(pm.response.code); });',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'GET',
            header: [{ key: 'Accept', value: 'application/json' }],
            url: {
              raw: '{{baseUrl}}/auth/oauth/google',
              host: ['{{baseUrl}}'],
              path: ['auth', 'oauth', 'google'],
            },
            description: 'Returns Google OAuth web redirect URL when GOOGLE_CLIENT_SECRET is configured.',
          },
        },
        {
          name: '1.9 Get Current User Alias (/me)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                ],
              },
            },
          ],
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/me',
              host: ['{{baseUrl}}'],
              path: ['me'],
            },
            description: 'Shortcut alias for /api/v1/auth/me.',
          },
        },
        {
          name: '1.10 Get User Profile (/users/profile)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                ],
              },
            },
          ],
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/users/profile',
              host: ['{{baseUrl}}'],
              path: ['users', 'profile'],
            },
            description: 'Compatibility endpoint returning logged-in user and birth details.',
          },
        },
        {
          name: '1.11 Update User Profile (/users/profile)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                ],
              },
            },
          ],
          request: {
            method: 'PUT',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  fullName: 'Aarav S. Mehta',
                  gender: 'male',
                  dob: '1995-03-15',
                  tobChoice: 'exact',
                  tobTime: '10:30:00',
                  pob: 'Mumbai, Maharashtra, India',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/users/profile',
              host: ['{{baseUrl}}'],
              path: ['users', 'profile'],
            },
            description: 'Updates primary user profile and birth details.',
          },
        },
      ],
    },
    {
      name: 'Flow 2: Multiple Profiles & Family Switcher',
      item: [
        {
          name: '2.1 List All Profiles',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/profiles',
              host: ['{{baseUrl}}'],
              path: ['profiles'],
            },
            description: 'Retrieves all family profiles for the current user and shows which is currently active.',
          },
        },
        {
          name: '2.2 Create Family Profile',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'if (pm.response.code === 201) {',
                  '    ' + DECRYPTED_JSON_HELPER,
                  '    if (res.data && res.data.id) {',
                  '        pm.environment.set("profileId", res.data.id);',
                  '        console.log("Profile ID stored:", res.data.id);',
                  '    }',
                  '}',
                ],
              },
            },
          ],
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  name: 'Pooja Mehta',
                  relationship: 'spouse',
                  gender: 'female',
                  dob: '1996-08-22',
                  tob: '14:15',
                  tobChoice: 'exact',
                  pob: 'Pune, Maharashtra, India',
                  latitude: 18.5204,
                  longitude: 73.8567,
                  timeZone: 'Asia/Kolkata',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/profiles',
              host: ['{{baseUrl}}'],
              path: ['profiles'],
            },
            description: 'Adds a family member profile (spouse, child, parent, sibling, partner, relative, friend).',
          },
        },
        {
          name: '2.3 Switch Active Profile',
          request: {
            method: 'POST',
            header: [],
            url: {
              raw: '{{baseUrl}}/profiles/{{profileId}}/activate',
              host: ['{{baseUrl}}'],
              path: ['profiles', '{{profileId}}', 'activate'],
            },
            description: 'Switches the active profile so that subsequent dashboard and kundali calculations reflect this family member.',
          },
        },
        {
          name: '2.4 Update Profile Details',
          request: {
            method: 'PUT',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  name: 'Pooja A. Mehta',
                  pob: 'Pune, Maharashtra, India',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/profiles/{{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['profiles', '{{profileId}}'],
            },
            description: 'Updates details of a family profile.',
          },
        },
      ],
    },
    {
      name: 'Flow 3: Home Dashboard & Notifications',
      item: [
        {
          name: '3.1 Get Home Dashboard Summary',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/home/dashboard',
              host: ['{{baseUrl}}'],
              path: ['home', 'dashboard'],
            },
            description: 'Fetches home dashboard greeting, active Mahadasha, daily horoscope glimpse, panchang snippet, and quick actions.',
          },
        },
        {
          name: '3.2 Get Home Dashboard in Marathi (?lang=mr)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/home/dashboard?lang=mr',
              host: ['{{baseUrl}}'],
              path: ['home', 'dashboard'],
              query: [{ key: 'lang', value: 'mr' }],
            },
            description: 'Fetches home dashboard with fully localized Marathi greeting, Kundali card (Rashi, Lagna), Daily Panchang snippet (Tithi, Nakshatra, Abhijit Muhurat), and Vidhilikhit Bot banner in Marathi.',
          },
        },
      ],
    },
    {
      name: 'Flow 4: My Kundali (Calculations & Charts - Phase 1 Enhanced)',
      item: [
        {
          name: '4.1 Kundali Overview & Chart (Includes Panchang, Avakhada, BirthDetails)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/overview?chartStyle=north_indian&profileId={{profileId}}&nodeCalculationMode=MEAN',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'overview'],
              query: [
                { key: 'chartStyle', value: 'north_indian', description: 'north_indian or south_indian' },
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'nodeCalculationMode', value: 'MEAN', description: 'MEAN or TRUE node calculation' },
              ],
            },
            description: 'Returns profile, summary (rashi, nakshatra, lagna), D1 whole-sign chart with SVG URL, and Phase 1 additive objects: birthDetails (gender, ISO dates, UTC birth datetime, structured place), panchang (tithi name/number/paksha, karana, yoga, nakshatra lord/pada, sunrise/sunset, ayanamsa), avakhada (varna, vashya, yoni, gana, nadi, rashi, rashiLord, charan, tatva, nameAlphabet, paya, yunja), and calculation metadata.',
          },
        },
        {
          name: '4.2 Graha Positions (9 Planets with Speeds, Lords & Dignity Booleans)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/grahas?profileId={{profileId}}&nodeCalculationMode=MEAN',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'grahas'],
              query: [
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'nodeCalculationMode', value: 'MEAN', description: 'MEAN or TRUE node calculation' },
              ],
            },
            description: 'Returns real ephemeris positions for all 9 grahas (Sun through Ketu). Includes Phase 1 additive fields: signLord, nakshatraLord, nakshatraPada, longitudeDegrees, latitudeDegrees, dailyMotionDegrees (speed), isExalted, isDebilitated, isOwnSign, isMoolatrikona booleans, and structured combustion object with orbDegrees.',
          },
        },
        {
          name: '4.3 Bhavas (12 Houses with Cusps, House Lords, Aspects & Strength)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/bhavas?profileId={{profileId}}&nodeCalculationMode=MEAN',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'bhavas'],
              query: [
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'nodeCalculationMode', value: 'MEAN', description: 'MEAN or TRUE node calculation' },
              ],
            },
            description: 'Analyzes all 12 houses (bhavas), resident grahas, Parashari Rahu/Ketu analysis, and Phase 1 additive fields: cusp (longitudeDegrees, degreeInSign), houseLord (planet, houseNumber, sign), aspects (grahas casting Drishti), strength (total, rupas, ratio, rank), and interpretation (summary, positiveFactors, challengeFactors).',
          },
        },
        {
          name: '4.4 Vargas (Complete 18 Shodashavarga Charts D1-D60)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/vargas?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'vargas'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Returns all 18 Parashari Shodashavarga divisional charts: D1 (Rashi), D2 (Hora), D3 (Drekkana), D4 (Chaturthamsha), D6 (Shashtamsha), D7 (Saptamsha), D8 (Ashtamsha), D9 (Navamsha), D10 (Dashamsha), D12 (Dwadashamsha), D16 (Shodasamsha), D20 (Vimsamsha), D24 (Chaturvimshamsha), D27 (Saptavimshamsha), D30 (Trimsamsha), D40 (Khavedamsha), D45 (Akshavedamsha), and D60 (Shashtiamsha), each with chartSvg, chartData, and calculationStatus.',
          },
        },
        {
          name: '4.5 Yogas (Planetary Combinations with Conditions & Evidence)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/yogas?profileId={{profileId}}&nodeCalculationMode=MEAN',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'yogas'],
              query: [
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'nodeCalculationMode', value: 'MEAN' },
              ],
            },
            description: 'Detects classical Vedic planetary yogas (Gaja Kesari, Budhaditya, Chandra-Mangal, Raja, Upachaya, etc.). Includes Phase 1 additive fields: ruleCode, conditions array with evidence (planet, referencePlanet, houseDistance), housesInvolved array, structured interpretation (positiveIndications, cautions), and calculationStatus.',
          },
        },
        {
          name: '4.6 Dasha (Vimshottari Lifecycle Timeline & Birth Balance)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/dasha?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'dasha'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Returns currentMahadasha, currentAntardasha, upcomingAntardashas, plus Phase 1 additive full 120-year mahadashas array (with nested antardashas and isCurrent status) and timeline object (birthNakshatra, birthNakshatraLord, balanceAtBirth: planet, years, months, days).',
          },
        },
        {
          name: '4.7 Render Chart SVG',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/chart-render/d1.svg?chartStyle=north_indian&profileId={{profileId}}&nodeCalculationMode=MEAN',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'chart-render', 'd1.svg'],
              query: [
                { key: 'chartStyle', value: 'north_indian' },
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'nodeCalculationMode', value: 'MEAN' },
              ],
            },
            description: 'Returns a standalone North Indian 12-house SVG vector diagram with exact zodiac sign numbers in each house cell and astrological planet symbols.',
          },
        },
        {
          name: '4.8 Strengths (Shadbala & Bhavbala)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/strengths?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'strengths'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Returns 6-fold Shadbala virupas (Sthaana, Kaala, Diga, Cheshta, Naisargika, Drik), total virupas, rupas, required rupas, ratio, rank, and ishtaPhala for 7 planets, plus 12-house Bhavbala.',
          },
        },
        {
          name: '4.9 Transits (Lagna & Moon Transits)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/transits?profileId={{profileId}}&asOf=2026-11-16',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'transits'],
              query: [
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'asOf', value: '2026-11-16', description: 'Target date for transits (YYYY-MM-DD)' },
              ],
            },
            description: 'Returns real-time Gochar transit charts from both Lagna and Moon with SVG chart URLs, house placements, signs, and retrograde statuses.',
          },
        },
        {
          name: '4.10 KP Astrology (Bhav Chalit, Sub-Lords & Ruling Planets)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/kp?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'kp'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Returns Krishnamurti Paddhati (KP) Bhav Chalit chart, Ruling Planets, KP Grahas with Star Lords and Sub-Lords, and 12 KP Cusps.',
          },
        },
        {
          name: '4.11 Ashtakavarga (Sarvashtakavarga & Bhinna Ashtakavarga)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/ashtakavarga?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'ashtakavarga'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Returns Sarvashtakavarga (SAV, summing to 337 bindus) and Bhinna Ashtakavarga (BAV) for the 7 classical planets across all 12 signs.',
          },
        },
        {
          name: '4.12 Doshas (Manglik, Kalsarpa & Sade Sati)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/doshas?profileId={{profileId}}&asOf=2026-11-16',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'doshas'],
              query: [
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'asOf', value: '2026-11-16', description: 'Target evaluation date' },
              ],
            },
            description: 'Evaluates Manglik Dosha checked from Lagna, Moon, and Venus; Kalsarpa Dosha along Rahu-Ketu axis; and active Sade Sati phase and timeline against natal Moon.',
          },
        },
        {
          name: '4.13 Recommendations (Rudraksha & Vedic Gemstones)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/recommendations?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'recommendations'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Provides Mukhi Rudraksha (1-9 Mukhi, ruling planet, deity, mantra, how to wear) and Gemstone recommendations (Life Stone, Lucky Stone, Fortune Stone with metals and mantras).',
          },
        },
      ],
    },
    {
      name: 'Flow 5: Matchmaking & Kundali Milan',
      item: [
        {
          name: '5.1 Calculate Compatibility & 36 Gunas',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'if (pm.response.code === 200) {',
                  '    ' + DECRYPTED_JSON_HELPER,
                  '    if (res.data && res.data.matchId) {',
                  '        pm.environment.set("matchId", res.data.matchId);',
                  '        console.log("Match ID stored:", res.data.matchId);',
                  '    }',
                  '}',
                ],
              },
            },
          ],
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  person1: {
                    name: 'Alivia Mondal',
                    gender: 'female',
                    dob: '1995-03-15',
                    tob: '10:30',
                    tobChoice: 'exact',
                    pob: 'Mumbai, Maharashtra, India',
                    latitude: 19.076,
                    longitude: 72.8777,
                    timeZone: 'Asia/Kolkata',
                  },
                  person2: {
                    name: 'Aarav Sharma',
                    gender: 'male',
                    dob: '1994-11-20',
                    tob: '14:15',
                    tobChoice: 'exact',
                    pob: 'Pune, Maharashtra, India',
                    latitude: 18.5204,
                    longitude: 73.8567,
                    timeZone: 'Asia/Kolkata',
                  },
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/matchmaking/calculate',
              host: ['{{baseUrl}}'],
              path: ['matchmaking', 'calculate'],
            },
            description: 'Calculates Ashtakoota 36 Gunas score, Manglik Dosha analysis for both charts, 7 compatibility dimensions, and recommendation.',
          },
        },
        {
          name: '5.2 Get Matchmaking Detailed Analysis',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/matchmaking/{{matchId}}/details',
              host: ['{{baseUrl}}'],
              path: ['matchmaking', '{{matchId}}', 'details'],
            },
            description: 'Fetches the 8 individual Ashtakoota scores (Varna, Vashya, Tara, Yoni, Graha Maitri, Gana, Bhakoot, Nadi) and 7 compatibility dimensions.',
          },
        },
      ],
    },
    {
      name: 'Flow 6: Daily Guidance & Panchang',
      item: [
        {
          name: '6.1 Forecast - Today',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/guidance/forecast?timeframe=today&profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['guidance', 'forecast'],
              query: [
                { key: 'timeframe', value: 'today' },
                { key: 'profileId', value: '{{profileId}}' },
              ],
            },
            description: 'Returns today\'s personalised forecast, Tithi, Nakshatra, Yoga, Karana, Rahu Kaal, Auspicious timings, lucky color & number.',
          },
        },
        {
          name: '6.2 Forecast - Tomorrow',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/guidance/forecast?timeframe=tomorrow&profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['guidance', 'forecast'],
              query: [
                { key: 'timeframe', value: 'tomorrow' },
                { key: 'profileId', value: '{{profileId}}' },
              ],
            },
            description: 'Returns tomorrow\'s planetary guidance and Panchang timings.',
          },
        },
        {
          name: '6.3 Forecast - This Week',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/guidance/forecast?timeframe=this_week&profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['guidance', 'forecast'],
              query: [
                { key: 'timeframe', value: 'this_week' },
                { key: 'profileId', value: '{{profileId}}' },
              ],
            },
            description: 'Returns 7-day weekly astrological forecast and planetary highlights.',
          },
        },
        {
          name: '6.4 Forecast - This Month',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/guidance/forecast?timeframe=this_month&profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['guidance', 'forecast'],
              query: [
                { key: 'timeframe', value: 'this_month' },
                { key: 'profileId', value: '{{profileId}}' },
              ],
            },
            description: 'Returns monthly transits overview, auspicious dates, and caution windows.',
          },
        },
      ],
    },
    {
      name: 'Flow 7: Specialized Astrology Reports',
      item: [
        {
          name: '7.1 Report Catalog with INR Pricing',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/reports/catalog',
              host: ['{{baseUrl}}'],
              path: ['reports', 'catalog'],
            },
            description: 'Fetches catalog of in-depth PDF reports with titles, descriptions, page counts, and INR prices.',
          },
        },
        {
          name: '7.2 Generate Report (Asynchronous Job)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'if (pm.response.code === 202) {',
                  '    ' + DECRYPTED_JSON_HELPER,
                  '    if (res.data && res.data.reportJobId) {',
                  '        pm.environment.set("reportJobId", res.data.reportJobId);',
                  '        console.log("Report Job ID stored:", res.data.reportJobId);',
                  '    }',
                  '}',
                ],
              },
            },
          ],
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  reportType: 'career_finances',
                  profileId: '{{profileId}}',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/reports/generate',
              host: ['{{baseUrl}}'],
              path: ['reports', 'generate'],
            },
            description: 'Submits an asynchronous background report generation request and receives a reportJobId.',
          },
        },
        {
          name: '7.3 Check Report Status & Download URL',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/reports/status/{{reportJobId}}',
              host: ['{{baseUrl}}'],
              path: ['reports', 'status', '{{reportJobId}}'],
            },
            description: 'Checks the status (processing / completed / failed) and retrieves the secure PDF download URL.',
          },
        },
      ],
    },
    {
      name: 'Flow 8: Ask Vidhilikhit AI Vedic Consultation Bot',
      item: [
        {
          name: '8.1 Get Chat History & Context',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/bot/chat/history?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['bot', 'chat', 'history'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Retrieves previous conversation history and active session information.',
          },
        },
        {
          name: '8.2 Send Consultation Message',
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  message: 'When will I experience positive career growth and job changes according to my current Mahadasha?',
                  profileId: '{{profileId}}',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/bot/chat/send',
              host: ['{{baseUrl}}'],
              path: ['bot', 'chat', 'send'],
            },
            description: 'Sends user question to the Vedic AI consultation bot with birth chart, Mahadasha, and transit context, receiving answer and follow-up chips.',
          },
        },
      ],
    },
    {
      name: 'Flow 9: Utility APIs (Locations & Timezones)',
      item: [
        {
          name: '9.1 Location Autocomplete',
          request: {
            auth: { type: 'noauth' },
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/locations/autocomplete?query=Mumb',
              host: ['{{baseUrl}}'],
              path: ['locations', 'autocomplete'],
              query: [{ key: 'query', value: 'Mumb' }],
            },
            description: 'Searches cities/locations and returns latitude, longitude, timezone (IANA), and GMT offset.',
          },
        },
      ],
    },
    {
      name: 'Flow 10: Full Kundali PDF Reports',
      item: [
        {
          name: '10.1 Generate Full Kundali PDF Report (202 Accepted)',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'if (pm.response.code === 202 || pm.response.code === 200) {',
                  '    ' + DECRYPTED_JSON_HELPER,
                  '    if (res.data && res.data.reportId) {',
                  '        pm.environment.set("reportId", res.data.reportId);',
                  '        console.log("Report ID stored successfully:", res.data.reportId);',
                  '    }',
                  '}',
                ],
              },
            },
          ],
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  profileId: '{{profileId}}',
                  chartStyle: 'north_indian',
                  language: 'en',
                  format: 'pdf',
                  asOfDate: '2026-11-16',
                  includeSections: [
                    'basic_details',
                    'panchang',
                    'avakhada',
                    'birth_charts',
                    'planetary_positions',
                    'vimshottari_dasha',
                    'transit_charts',
                    'shadbala_bhavbala',
                    'kp_astrology',
                    'ashtakavarga',
                    'divisional_charts',
                    'yoga_combinations',
                    'rudraksha',
                    'gemstones',
                    'dosha_analysis',
                  ],
                  options: {
                    includeOuterPlanets: true,
                    includeInterpretations: true,
                    includeCharts: true,
                  },
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/kundali/report/generate',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'report', 'generate'],
            },
            description: 'Initiates asynchronous 55-page comprehensive Vedic horoscope PDF generation workflow returning 202 Accepted, reportId, and statusUrl.',
          },
        },
        {
          name: '10.2 Get Report Status',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/report/{{reportId}}/status',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'report', '{{reportId}}', 'status'],
            },
            description: 'Polls status of report generation; returns COMPLETED with progress: 100, downloadUrl, pageCount (55), and expiresAt.',
          },
        },
        {
          name: '10.3 List Report History',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/reports?profileId={{profileId}}&page=1&limit=10',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'reports'],
              query: [
                { key: 'profileId', value: '{{profileId}}' },
                { key: 'page', value: '1' },
                { key: 'limit', value: '10' },
              ],
            },
            description: 'Lists paginated history of generated reports for the specified profile.',
          },
        },
      ],
    },
    {
      name: 'Flow 11: Numerology Module (Chaldean & Sankhya Shastra)',
      item: [
        {
          name: '11.1 Calculate Numerology Profile',
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  fullName: 'Arjun Sharma',
                  dob: '1999-07-29',
                  targetYear: 2026,
                  system: 'chaldean',
                  isTransliterationConfirmed: true,
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/numerology/calculate',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'calculate'],
            },
            description: 'Computes Mulank (Birth Number), Bhagyank (Destiny Number), Namank (Name Number in Chaldean), and Personal Cycles (Year, Month, Day). Powers Screen 3 & 4.',
          },
        },
        {
          name: '11.2 Get Active Numerology Profile',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/numerology/profile?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'profile'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Fetches active profile Golden Trio (Destiny, Birth, Name numbers) and active cycles for Screen 4.',
          },
        },
        {
          name: '11.3 Destiny Number Deep Analysis',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/numerology/destiny/2',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'destiny', '2'],
            },
            description: 'Provides attributes, planetary ruler, favourable numbers, days, colors, gemstones, strengths, challenges, and Kundali synergy for any root number (1-9). Powers Screen 5.',
          },
        },
        {
          name: '11.4 Core Numbers Summary',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/numerology/core-numbers?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'core-numbers'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Returns all 6 core numbers (Birth, Destiny, Name, Personal Year, Personal Month, Personal Day) with compound reductions for Screen 6.',
          },
        },
        {
          name: '11.5 Calculation Breakdown',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/numerology/calculation-breakdown?fullName=Arjun+Sharma&dob=1999-07-29&system=chaldean',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'calculation-breakdown'],
              query: [
                { key: 'fullName', value: 'Arjun Sharma' },
                { key: 'dob', value: '1999-07-29' },
                { key: 'system', value: 'chaldean' },
              ],
            },
            description: 'Delivers letter-by-letter Chaldean numeric values and step-by-step Destiny addition formulas for Screen 7.',
          },
        },
        {
          name: '11.6 Personal Cycles & Multi-Year Forecast',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/numerology/personal-cycles?dob=1999-07-29&year=2026',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'personal-cycles'],
              query: [
                { key: 'dob', value: '1999-07-29' },
                { key: 'year', value: '2026' },
              ],
            },
            description: 'Returns active Personal Year, Month, and Day cycles, and a 6-year multi-year forecast for Screen 8.',
          },
        },
        {
          name: '11.7 Numerology & Kundali Planetary Synergy',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/numerology/kundali-alignment?profileId={{profileId}}',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'kundali-alignment'],
              query: [{ key: 'profileId', value: '{{profileId}}' }],
            },
            description: 'Cross-analyzes user Destiny Number ruling planet with their Vedic Kundali planetary placements and Bhava lords for Screen 9.',
          },
        },
        {
          name: '11.8 Numerology Compatibility Analysis',
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  yourName: 'Arjun Sharma',
                  partnerName: 'Kavya Mehta',
                  yourDob: '1999-07-29',
                  partnerDob: '2000-11-14',
                  relationshipType: 'romantic',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/numerology/compatibility',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'compatibility'],
            },
            description: 'Computes numerological compatibility across the 3 Pillars of Harmony (Emotional, Intellectual, Long-Term Vision) for Screen 10.',
          },
        },
        {
          name: '11.9 Download 10-Page Numerology PDF Report',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 200", function () { pm.response.to.have.status(200); });',
                  'pm.test("Content-Type is application/pdf", function () { pm.expect(pm.response.headers.get("Content-Type")).to.include("application/pdf"); });',
                ],
              },
            },
          ],
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  fullName: 'Arjun Sharma',
                  dob: '1999-07-29',
                  targetDate: '2026-11-29',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/numerology/report/download',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'report', 'download'],
            },
            description: 'Generates and downloads the dedicated 10-page Chaldean Numerology PDF report (encrypted request body, binary PDF response).',
          },
        },
      ],
    },
    {
      name: 'Flow 12: Multilingual Support (12 Indian Languages & i18n)',
      item: [
        {
          name: '12.1 List All Supported Languages',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/languages',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'languages'],
            },
            description: 'Returns all 12 supported Indian regional languages (Marathi, Hindi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Odia, Assamese, Urdu) plus English with ISO codes, native scripts, app names, and text direction.',
          },
        },
        {
          name: '12.2 Get Language Dictionary (Marathi - विधिलिखित)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/translations?lang=mr',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'translations'],
              query: [{ key: 'lang', value: 'mr' }],
            },
            description: 'Returns complete astrological and numerological dictionary for Marathi (Grahas, Rashis, Nakshatras, Bhavas, Ashtakoota, Doshas, Numerology, Archetypes, Gemstones).',
          },
        },
        {
          name: '12.3 Get Language Dictionary (Hindi - विधिलिखित)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/translations?lang=hi',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'translations'],
              query: [{ key: 'lang', value: 'hi' }],
            },
            description: 'Returns complete Hindi translation dictionary.',
          },
        },
        {
          name: '12.4 Get Language Dictionary (Gujarati - વિધિલિખિત)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/translations?lang=gu',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'translations'],
              query: [{ key: 'lang', value: 'gu' }],
            },
            description: 'Returns complete Gujarati translation dictionary.',
          },
        },
        {
          name: '12.5 Get Language Dictionary (Tamil - விதிலிகிதம்)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/translations?lang=ta',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'translations'],
              query: [{ key: 'lang', value: 'ta' }],
            },
            description: 'Returns complete Tamil translation dictionary.',
          },
        },
        {
          name: '12.6 Get Language Dictionary (Telugu - విధిలిఖితం)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/translations?lang=te',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'translations'],
              query: [{ key: 'lang', value: 'te' }],
            },
            description: 'Returns complete Telugu translation dictionary.',
          },
        },
        {
          name: '12.7 Get Language Dictionary (Bengali - বিধিলিখিত)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/translations?lang=bn',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'translations'],
              query: [{ key: 'lang', value: 'bn' }],
            },
            description: 'Returns complete Bengali translation dictionary.',
          },
        },
        {
          name: '12.8 Get Language Dictionary (Urdu - مُقَدَّر)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/i18n/translations?lang=ur',
              host: ['{{baseUrl}}'],
              path: ['i18n', 'translations'],
              query: [{ key: 'lang', value: 'ur' }],
            },
            description: 'Returns complete Urdu translation dictionary with RTL direction.',
          },
        },
        {
          name: '12.9 Numerology Calculation in Marathi (?lang=mr)',
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  fullName: 'Arjun Sharma',
                  dob: '1999-07-29',
                  targetYear: 2026,
                  system: 'chaldean',
                  isTransliterationConfirmed: true,
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/numerology/calculate?lang=mr',
              host: ['{{baseUrl}}'],
              path: ['numerology', 'calculate'],
              query: [{ key: 'lang', value: 'mr' }],
            },
            description: 'Calculates complete numerology profile returning localized Marathi messages and terms.',
          },
        },
        {
          name: '12.10 Kundali Grahas in Hindi (?lang=hi)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/grahas?lang=hi',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'grahas'],
              query: [{ key: 'lang', value: 'hi' }],
            },
            description: 'Returns 9 planetary positions enriched with localized Hindi planet names, signs, nakshatras, and dignities.',
          },
        },
        {
          name: '12.11 Matchmaking with Accept-Language Header (Tamil - ta)',
          request: {
            method: 'POST',
            header: [
              { key: 'Content-Type', value: 'application/json' },
              { key: 'Accept-Language', value: 'ta' },
            ],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  boy: {
                    name: 'Karthik',
                    dob: '1995-03-15',
                    tob: '10:30',
                    pob: 'Chennai, Tamil Nadu, India',
                    latitude: 13.0827,
                    longitude: 80.2707,
                  },
                  girl: {
                    name: 'Deepa',
                    dob: '1997-08-20',
                    tob: '14:15',
                    pob: 'Madurai, Tamil Nadu, India',
                    latitude: 9.9252,
                    longitude: 78.1198,
                  },
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/matchmaking/calculate',
              host: ['{{baseUrl}}'],
              path: ['matchmaking', 'calculate'],
            },
            description: 'Calculates 36-guna compatibility and Ashtakootas localized in Tamil via HTTP Accept-Language header.',
          },
        },
        {
          name: '12.12 Matchmaking with Body Language Parameter (Gujarati - gu)',
          request: {
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  boy: {
                    name: 'Aarav Patel',
                    dob: '1996-04-12',
                    tob: '09:00',
                    latitude: 23.0225,
                    longitude: 72.5714,
                  },
                  girl: {
                    name: 'Pooja Shah',
                    dob: '1998-11-25',
                    tob: '18:45',
                    latitude: 22.3072,
                    longitude: 73.1812,
                  },
                  language: 'gu',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/matchmaking/calculate',
              host: ['{{baseUrl}}'],
              path: ['matchmaking', 'calculate'],
            },
            description: 'Calculates compatibility and returns Gujarati localized response via JSON body parameter "language": "gu".',
          },
        },
        {
          name: '12.13 Kundali Overview in Marathi (?lang=mr)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/overview?lang=mr',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'overview'],
              query: [{ key: 'lang', value: 'mr' }],
            },
            description: 'Returns D1 Kundali overview with fully localized Marathi Rashi, Lagna, Nakshatra, and Element details.',
          },
        },
        {
          name: '12.14 Kundali Doshas in Marathi (?lang=mr)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/doshas?lang=mr',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'doshas'],
              query: [{ key: 'lang', value: 'mr' }],
            },
            description: 'Evaluates Manglik, Kalsarpa, and Sade Sati doshas with full Marathi descriptions, rule breakdowns, and status.',
          },
        },
        {
          name: '12.15 Kundali Recommendations in Marathi (?lang=mr)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/kundali/recommendations?lang=mr',
              host: ['{{baseUrl}}'],
              path: ['kundali', 'recommendations'],
              query: [{ key: 'lang', value: 'mr' }],
            },
            description: 'Returns localized Vedic Rudraksha Mukhi recommendations, deities, wearing rules, and gemstone recommendations in Marathi.',
          },
        },
        {
          name: '12.16 Daily Guidance Forecast in Marathi (?lang=mr)',
          request: {
            method: 'GET',
            header: [],
            url: {
              raw: '{{baseUrl}}/guidance/forecast?lang=mr',
              host: ['{{baseUrl}}'],
              path: ['guidance', 'forecast'],
              query: [{ key: 'lang', value: 'mr' }],
            },
            description: 'Returns daily astrology forecast, Panchang snippet (Tithi, Nakshatra, Abhijit), career/finance/relationships domains, and affirmations in Marathi.',
          },
        },
      ],
    },
    {
      name: 'Flow 13: Contact Us & Support',
      item: [
        {
          name: '13.1 Submit Contact Us Inquiry',
          event: [
            {
              listen: 'test',
              script: {
                type: 'text/javascript',
                exec: [
                  'pm.test("Status is 201", function () { pm.response.to.have.status(201); });',
                  DECRYPTED_JSON_HELPER,
                  'pm.test("Inquiry recorded with inquiryId", function () {',
                  '    pm.expect(res.success).to.eql(true);',
                  '    pm.expect(res.data.inquiryId).to.be.a("string");',
                  '    pm.expect(res.data.status).to.eql("received");',
                  '});',
                ],
              },
            },
          ],
          request: {
            auth: { type: 'noauth' },
            method: 'POST',
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: {
              mode: 'raw',
              raw: JSON.stringify(
                {
                  fullName: 'Aarav Mehta',
                  email: 'aarav@example.com',
                  subject: 'Report inquiry, payment support, or general question',
                  message: 'Hello Vidhilikhit team, I need assistance with my personalized Kundali PDF report.',
                },
                null,
                2
              ),
            },
            url: {
              raw: '{{baseUrl}}/contact',
              host: ['{{baseUrl}}'],
              path: ['contact'],
            },
            description: 'Submits a Contact Us inquiry (Full Name, Email Address, Subject, Message), stores it in MySQL contact_inquiries, and dispatches an email to official@vidhilikhit.net.',
          },
        },
      ],
    },
  ],
};

const outputPath = path.resolve(__dirname, '../../postman/Vidhilikhit_Vedic_API.postman_collection.json');
fs.writeFileSync(outputPath, JSON.stringify(collection, null, 2), 'utf-8');
console.log(`✅ Postman Collection successfully written to: ${outputPath}`);

