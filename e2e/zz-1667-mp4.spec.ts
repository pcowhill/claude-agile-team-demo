import { test } from '@playwright/test'
import { NO_FILE_PICKERS_FLAG } from './noFilePickers'
import { measure } from './zz1667'

// Playwright's own Chromium has no H.264. The runner's Chrome has.
test.use({ channel: 'chrome', launchOptions: { args: [NO_FILE_PICKERS_FLAG] } })
measure('MP4')
