// Serve no media, cached lists or private data on the old public origin.
export default {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
    if (path==='/' || path==='/index.html') {
      return new Response(null,{status:302,headers:{...headers,Location:'https://zap-rdc.apps.bot-hosting.cloud/'}});
    }
    return new Response(null,{status:410,headers});
  }
};
