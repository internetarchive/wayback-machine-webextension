/* global describe, it */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { JSDOM } = require('jsdom')

const extension = path.join(__dirname, '../webextension')
const source = file => fs.readFileSync(path.join(extension, file), 'utf8')
const jobId = 'spn2-capture-job'
const extensionUrl = 'chrome-extension://abc123/'

async function saveWithResourceWindow(pageUrl, outcome) {
  let opened
  let ready
  let listener
  let pendingStatus
  const statusRequests = []
  const event = { addListener() {} }
  let finish
  const finished = new Promise(resolve => { finish = resolve })
  const context = vm.createContext({
    URL,
    URLSearchParams,
    Headers,
    console,
    setTimeout() {},
    hostURL: 'https://web.archive.org/',
    hostHeaders: {},
    isValidUrl: () => true,
    isNotExcludedUrl: () => true,
    setupContextMenus() {},
    checkLastError() {},
    notifyMsg() {},
    sleep: () => ready,
    openByWindowSetting(url, mode) {
      assert.equal(typeof url, 'string')
      assert.equal(mode, 'windows')
      opened = new JSDOM(source('resource-list.html'), { url, runScripts: 'outside-only' })
      const { window } = opened
      window.chrome = { runtime: { onMessage: { addListener: callback => { listener = callback } } } }
      window.eval(source('libs/jquery.js'))
      window.eval(source('scripts/resource-list.js'))
      ready = new Promise(resolve => window.$(resolve))
    },
    async fetch(url, options) {
      if (options.method === 'POST') {
        return { json: async () => ({ job_id: jobId }) }
      }
      statusRequests.push(url)
      if (statusRequests.length === 1) {
        return { headers: new Headers(), json: async () => ({ status: 'pending' }) }
      }
      if (outcome === 'network error') {
        throw new Error('Network failed')
      }
      const data = outcome === 'success'
        ? { status: 'success', resources: [], timestamp: '20260101000000', original_url: pageUrl }
        : { status: 'error', message: 'Capture failed' }
      return { headers: new Headers(), json: async () => data }
    },
    chrome: {
      storage: { local: { get(keys, onSettings) { onSettings({ resource_list_setting: true }) } } },
      action: { onClicked: event },
      webRequest: { onErrorOccurred: event, onCompleted: event },
      tabs: { onUpdated: event, onActivated: event },
      permissions: { onAdded: event },
      contextMenus: { onClicked: event },
      runtime: {
        getURL: file => extensionUrl + file,
        onStartup: event,
        onInstalled: event,
        onMessage: event,
        sendMessage(message) {
          listener?.(message)
          if (message.message === 'resource_list_show') {
            if (message.data.status === 'pending') {
              pendingStatus = opened.window.$('#current-status').text()
            } else {
              finish()
            }
          } else if (message.message === 'resource_list_show_error') {
            finish()
          }
        }
      }
    }
  })
  vm.runInContext(source('scripts/background.js'), context)
  // Keep toolbar and unrelated archive bookkeeping out of this test.
  for (const name of ['addToolbarState', 'removeToolbarState', 'incrementCount', 'updateWaybackCountBadge', 'checkSaveToMyWebArchive']) {
    context[name] = () => {}
  }
  context.savePageNow({ id: 1 }, pageUrl)
  await finished
  const { window } = opened
  const $ = window.$
  try {
    assert.equal($('#status-title').text(), outcome === 'success' ? 'Done.' : 'Error')
    assert.equal($('.loader').css('display'), 'none')
    assert.equal(pendingStatus, 'Processing...')
    assert.equal($('#current-url').text(), pageUrl)
    const parsed = new URL(window.location.href)
    assert.equal(parsed.searchParams.get('url'), pageUrl)
    assert.deepEqual(parsed.searchParams.getAll('job_id'), [jobId])
    assert.deepEqual(statusRequests, Array(2).fill('https://web.archive.org/save/status/' + jobId))
    if (outcome === 'success') {
      assert.equal($('#snapshot-url').attr('href'), 'https://web.archive.org/web/20260101000000/' + pageUrl)
    } else {
      assert.equal($('#message').text(), outcome === 'network error' ? 'Network failed' : 'Capture failed')
    }
    assert.equal(parsed.hash, outcome === 'network error' ? '#not_refreshed' : '#refreshed')
  } finally {
    window.close()
  }
}

describe('Save Page Now resource window', () => {
  const suffixes = [
    '/page',
    '/page?a=1&b=2',
    '/page?q=one&job_id=inner&tag=x&tag=y',
    '/page?q=a+b',
    '/page?q=a%2Bb',
    '/page#section',
    '/page?q=a%2Bb#section'
  ]
  for (const suffix of suffixes) {
    for (const outcome of ['success', 'error', 'network error']) {
      it('shows ' + outcome + ' for ' + suffix, async () => {
        await saveWithResourceWindow('https://example.com' + suffix, outcome)
      })
    }
  }
})
