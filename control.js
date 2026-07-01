// <ip>  <UP|DOWN|LEFT|RIGHT>

const net = require('net');

module.exports = function moveTo(ip, action) {
    var client = new net.Socket();
    
    // Normalize action to lowercase for the protocol
    const direction = action.toLowerCase();
    
    // RTSP SET_PARAMETER format for Yoosee PTZ
    const contentType = `ptzCmd:${direction}`;
    const command = `SET_PARAMETER rtsp://${ip}/onvif1 RTSP/1.0\n` +
                    `CSeq: 1\n` +
                    `LibVLC/2.2.1 (LIVE555 Streaming Media v2014.07.25)\n` +
                    `Accept: application/sdp\n` +
                    `Content-length: ${contentType.length}\n` +
                    `Content-type: ${contentType}\n\n`;
    
    client.connect(554, ip, function() {
        console.log(`Connected to ${ip}:554, sending ${direction} command`);
        
        // Send command multiple times for continuous movement
        let count = 0;
        const interval = setInterval(() => {
            if (count >= 5) {
                clearInterval(interval);
                client.destroy();
                return;
            }
            client.write(command);
            count++;
        }, 100);
    });

    client.on('data', function(data) {
        console.log('Received: ' + data.toString());
        if (data.toString().includes('RTSP/1.0 200 OK')) {
            console.log(`Success: Camera accepted ${direction} command`);
        } else {
            console.log(`Failed: Camera rejected ${direction} command`);
        }
    });

    client.on('error', function(err) {
        console.error('Connection error:', err.message);
    });

    client.on('close', function() {
        console.log('Connection closed');
    });
}