// cPanel "Setup Node.js App" / Passenger başlangıç dosyası (Application startup file: app.js)
'use strict';
const app = require('./server/index.js');
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`BERLINER başvuru sistemi çalışıyor (port ${port})`));
