'use strict'
on('newGame', importMovie)
firstGame()
const requestedVideo = new URLSearchParams(location.hash.slice(1)).get('youtube')
if (requestedVideo && /^[A-Za-z0-9_-]{11}$/.test(requestedVideo)) {
  importMovie()
  $('url').value = 'https://youtu.be/' + requestedVideo
  $('resolve').click()
}
requestAnimationFrame(run)
