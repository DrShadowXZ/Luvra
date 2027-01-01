// Connects to main.py through Qt's web channel, or to a stand-in when the page runs in a browser.
export function connect() {
  if (window.LuvraDemo) return Promise.resolve(window.LuvraDemo)
  return new Promise((done, fail) => {
    if (!window.qt || !window.QWebChannel) return fail(new Error('Open this page from the Luvra app'))
    new QWebChannel(qt.webChannelTransport, channel => done(channel.objects.host))
  })
}
