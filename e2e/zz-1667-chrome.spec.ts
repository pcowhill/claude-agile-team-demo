import { test } from '@playwright/test'
import { NO_FILE_PICKERS_FLAG } from './noFilePickers'
import { measureFix } from './zz1667'

test.use({ channel: 'chrome', launchOptions: { args: [NO_FILE_PICKERS_FLAG] } })
measureFix()
