// CloudFront Function (viewer request) for the site's static files.
//   /<club>/                      -> /_club/index.html          (the page reads the club name from the address)
//   /<club>/next|archive|suggest/ -> /_club/<page>/index.html
//   /<club>  /<club>/next  /admin -> redirect to add the trailing slash; folders serve their index.html
// /api/* and /assets/* never reach this function. The reserved names must match api/lib/slug.js.
// tests/unit/rewrite.test.js runs this very file.
var RESERVED = ['admin', 'help', 'about', 'api', 'assets', 'css', 'js', 'img'];

function redirect(uri, querystring) {
  var query = Object.keys(querystring || {}).map(function (k) { return k + '=' + querystring[k].value; }).join('&');
  return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: uri + (query ? '?' + query : '') } } };
}

function handler(event) {
  var request = event.request;
  var uri = request.uri;

  var club = /^\/([a-z0-9][a-z0-9-]{1,38}[a-z0-9])(?:\/(next|archive|suggest))?(\/?)$/.exec(uri);
  if (club && RESERVED.indexOf(club[1]) === -1) {
    if (!club[3]) return redirect(uri + '/', request.querystring);
    request.uri = '/_club/' + (club[2] ? club[2] + '/' : '') + 'index.html';
    return request;
  }

  if (uri.charAt(uri.length - 1) === '/') {
    request.uri = uri + 'index.html';
  } else if (uri.lastIndexOf('.') < uri.lastIndexOf('/')) {
    return redirect(uri + '/', request.querystring);
  }
  return request;
}
