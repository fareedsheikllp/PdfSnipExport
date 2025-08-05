const { app, BrowserWindow } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let serverProcess = null;
let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    },
    show: false // Don't show until server is ready
  });

  mainWindow.loadFile('index.html');
  
  // Show window when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });
}

function startEmbeddedServer() {
  return new Promise((resolve, reject) => {
    // Server is in the same directory as the main app
    const serverPath = path.join(__dirname, '..', '..', 'gliggo_server.exe');
    
    console.log('Starting server from:', serverPath);
    
    try {
      serverProcess = spawn(serverPath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        cwd: path.join(__dirname, '..', '..')
      });
      
      let serverReady = false;
      
      serverProcess.stdout.on('data', (data) => {
        const output = data.toString();
        console.log('Server output:', output);
        
        // Look for server startup messages
        if (output.includes('Running on') || output.includes('5001')) {
          if (!serverReady) {
            serverReady = true;
            console.log('✅ Server is ready!');
            resolve();
          }
        }
      });
      
      serverProcess.stderr.on('data', (data) => {
        console.log('Server error:', data.toString());
      });
      
      serverProcess.on('close', (code) => {
        console.log(`Server process exited with code ${code}`);
      });
      
      serverProcess.on('error', (err) => {
        console.error('Failed to start server:', err);
        reject(err);
      });
      
      // Fallback: assume server is ready after 3 seconds
      setTimeout(() => {
        if (!serverReady) {
          console.log('⏰ Assuming server is ready (timeout)');
          resolve();
        }
      }, 3000);
      
    } catch (error) {
      console.error('Error starting server:', error);
      reject(error);
    }
  });
}

app.whenReady().then(async () => {
  console.log('🚀 Starting Gliggo PDF Extractor...');
  
  try {
    await startEmbeddedServer();
    console.log('✅ Server started successfully');
  } catch (error) {
    console.error('❌ Failed to start server:', error);
  }
  
  createWindow();
});

app.on('window-all-closed', () => {
  // Kill the server process when app closes
  if (serverProcess) {
    console.log('🛑 Stopping server...');
    serverProcess.kill();
  }
  
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// Ensure server is killed when app quits
app.on('before-quit', () => {
  if (serverProcess) {
    serverProcess.kill();
  }
});