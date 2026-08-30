const express = require('express');
const expressAccessToken = require('express-access-token');
const fs = require('fs');
const moveTo = require('./control');
const { spawn } = require('child_process');

const app = express();
app.use(express.static('public'));

var actionArray = [
    "UP",
    "DOWN",
    "LEFT",
    "RIGHT"
]

const ipCheck = (ip) => {
    let regexExp = /^(([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\.){3}([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$/gi;
    return regexExp.test(ip);
}

const firewall = (req, res, next) => {
    try {
        let accessToken = fs.readFileSync('./token.txt', 'utf8').trim();
        if(accessToken !== req.params.token) return res.status(403).send('Forbidden');
        if(!ipCheck(req.params.ip)) return res.status(403).send('Not a valid IP');
        next();
    } catch (err) {
        console.error(err);
        return res.status(403).send('Forbidden');
    }
};

app.get('/:token/:ip/up',
  expressAccessToken, 
  firewall, 
  (req, res) => {
    moveTo(req.params.ip, actionArray[0]);
    res.send('Action up performed successfully');
});

app.get('/:token/:ip/down',
  expressAccessToken, 
  firewall, 
  (req, res) => {
    moveTo(req.params.ip, actionArray[1]);
    res.send('Action down performed successfully');
});

app.get('/:token/:ip/left',
  expressAccessToken, 
  firewall, 
  (req, res) => {
    moveTo(req.params.ip, actionArray[2]);
    res.send('Action left performed successfully');
});

app.get('/:token/:ip/right',
  expressAccessToken, 
  firewall, 
  (req, res) => {
    moveTo(req.params.ip, actionArray[3]);
    res.send('Action right performed successfully');
});

// RTSP to JPEG snapshot with digest authentication
app.get('/snapshot', (req, res) => {
  const rtspUrl = 'rtsp://admin:mogens1024@192.168.1.34:554/onvif1';
  
  res.header('Content-Type', 'image/jpeg');
  res.header('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.header('Access-Control-Allow-Origin', '*');
  
  const ffmpeg = spawn('ffmpeg', [
    '-rtsp_transport', 'tcp',
    '-stimeout', '5000000',
    '-i', rtspUrl,
    '-f', 'image2',
    '-vframes', '1',
    '-q:v', '3',
    '-vf', 'scale=640:-2',
    '-'
  ]);

  let chunks = [];
  let hasError = false;

  ffmpeg.stdout.on('data', (chunk) => {
    chunks.push(chunk);
  });

  ffmpeg.on('close', () => {
    const buffer = Buffer.concat(chunks);
    if (buffer.length > 1000) {
      res.send(buffer);
    } else {
      res.status(500).send('Failed to capture snapshot');
    }
  });

  ffmpeg.stderr.on('data', (data) => {
    const msg = data.toString();
    if (msg.includes('Error') || msg.includes('error')) {
      console.error('FFmpeg stderr:', msg);
    }
  });

  ffmpeg.on('error', (err) => {
    hasError = true;
    console.error('FFmpeg error:', err);
    res.status(500).send('Snapshot error');
  });

  req.on('close', () => {
    ffmpeg.kill();
  });
});

// RTSP to MJPEG stream via GStreamer with digest auth
app.get('/stream', (req, res) => {
  const rtspUrl = 'rtsp://admin:mogens1024@192.168.1.34:554/onvif1';
  
  res.header('Content-Type', 'multipart/x-mixed-replace; boundary=frame');
  res.header('Cache-Control', 'no-cache');
  res.header('Connection', 'keep-alive');
  res.header('Access-Control-Allow-Origin', '*');
  
  const gst = spawn('gst-launch-1.0', [
    'rtspsrc', `location=${rtspUrl}`, '!',
    'rtph264depay', '!',
    'h264parse', '!',
    'avdec_h264', '!',
    'videoconvert', '!',
    'videoscale', '!',
    'video/x-raw,width=640,height=-1', '!',
    'jpegenc', '!',
    'multipartmux', '!',
    'fdsink', 'fd=1'
  ]);

  gst.on('error', (err) => {
    console.error('GStreamer error:', err);
    if (!res.headersSent) {
      res.status(500).send('Stream error');
    }
  });

  gst.stdout.pipe(res);

  gst.stderr.on('data', (data) => {
    const msg = data.toString();
    if (msg.includes('Error') || msg.includes('error')) {
      console.error('GStreamer stderr:', msg);
    }
  });

  req.on('close', () => {
    gst.kill();
  });
});

app.get('/stream.flv', (req, res) => {
  const rtspUrl = 'rtsp://admin:mogens1024@192.168.1.34:554/onvif1';
  
  res.header('Content-Type', 'video/x-flv');
  
  const ffmpeg = spawn('ffmpeg', [
    '-rtsp_transport', 'tcp',
    '-err_detect', 'ignore_err',
    '-fflags', '+genpts+igndts',
    '-flags', '+low_delay',
    '-strict', 'experimental',
    '-i', rtspUrl,
    '-c:v', 'copy',
    '-c:a', 'copy',
    '-f', 'flv',
    'pipe:1'
  ]);

  ffmpeg.on('error', (err) => {
    console.error('FFmpeg error:', err);
    if (!res.headersSent) {
      res.status(500).send('Stream error');
    }
  });

  ffmpeg.stdout.pipe(res);

  ffmpeg.stderr.on('data', (data) => {
    const msg = data.toString();
    if (msg.includes('Error') || msg.includes('error')) {
      console.error('FFmpeg stderr:', msg);
    }
  });

  req.on('close', () => {
    ffmpeg.kill();
  });
});

app.get('/stream.m3u8', (req, res) => {
  res.header('Content-Type', 'application/vnd.apple.mpegurl');
  res.send('#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n/stream.ts');
});

const PORT = 8080
app.listen(PORT, () => console.log(`app listening at: ${PORT}`));