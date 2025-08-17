#!/bin/bash

# Server configuration
SERVER_IP="192.168.2.44"
SERVER_USER="root"
SSH_KEY="~/.ssh/id_rsa"
SERVER_PATH="/var/www/ocr-labeling"

echo "Starting deployment with CRAFT support..."

# Check if folders exist
if [ ! -d "ocr-labeling-frontend" ]; then
    echo "Error: ocr-labeling-frontend folder not found"
    exit 1
fi

if [ ! -d "ocr-labeling-backend" ]; then
    echo "Error: ocr-labeling-backend folder not found"
    exit 1
fi

echo "Building frontend..."
cd ocr-labeling-frontend
npm install
npm run build
cd ..

echo "Uploading files to server..."
rsync -avz --progress --delete \
  -e "ssh -i $SSH_KEY" \
  --exclude 'node_modules/' \
  --exclude '.git/' \
  --exclude '__pycache__/' \
  --exclude 'venv/' \
  --exclude '*.pyc' \
  --exclude '.DS_Store' \
  ./ $SERVER_USER@$SERVER_IP:$SERVER_PATH/

echo "Setting up on server..."
ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP << 'ENDSSH'

cd /var/www/ocr-labeling

echo "Setting up backend with CRAFT support..."
cd ocr-labeling-backend

# Create virtual environment
if [ ! -d "venv" ]; then
    python3 -m venv venv
fi

source venv/bin/activate

# Upgrade pip first
pip install --upgrade pip

# Install PyTorch for Linux (with CUDA support if available)
echo "Installing PyTorch..."
if command -v nvidia-smi &> /dev/null; then
    echo "NVIDIA GPU detected, installing CUDA version..."
    pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
else
    echo "No NVIDIA GPU detected, installing CPU version..."
    pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cpu
fi

# Install EasyOCR and other requirements
echo "Installing EasyOCR and other requirements..."
pip install easyocr
pip install -r requirements.txt

# Create directories for uploaded models and data
mkdir -p uploaded_models
mkdir -p ground_truth
mkdir -p edited_ocr
mkdir -p temp_uploads

# Set permissions
chmod 755 uploaded_models
chmod 755 ground_truth
chmod 755 edited_ocr
chmod 755 temp_uploads

# Stop old backend processes
echo "Stopping old backend processes..."
pkill -f "python3 main.py" || true
pkill -f "uvicorn main:app" || true

# Wait a moment for processes to stop
sleep 2

# Check GPU status
echo "Checking GPU status..."
if command -v nvidia-smi &> /dev/null; then
    nvidia-smi --query-gpu=name,memory.total,memory.used --format=csv,noheader,nounits
    export CUDA_VISIBLE_DEVICES="0"
    echo "GPU acceleration enabled"
else
    export CUDA_VISIBLE_DEVICES=""
    echo "CPU-only mode"
fi

# Start new backend process with CRAFT support
echo "Starting new backend process with CRAFT support..."
nohup python3 main.py > /tmp/backend.log 2>&1 &

# Wait a moment for backend to start
sleep 5

# Check if backend started successfully
if pgrep -f "python3 main.py" > /dev/null; then
    echo "Backend started successfully"
    
    # Test backend health
    sleep 2
    if curl -f http://localhost:8001/ &> /dev/null; then
        echo "Backend health check passed"
        
        # Test CRAFT endpoint
        if curl -f http://localhost:8001/craft/status &> /dev/null; then
            echo "CRAFT service is running"
        else
            echo "Warning: CRAFT service may not be fully initialized"
        fi
    else
        echo "Warning: Backend health check failed"
    fi
else
    echo "Error: Backend failed to start"
    echo "Last 20 lines of backend log:"
    tail -20 /tmp/backend.log
fi

echo "Setting up frontend..."
cd ../ocr-labeling-frontend

# Copy built files to web server
cp -r build/* /var/www/html/

# Update nginx configuration for CRAFT support
if [ -f "/etc/nginx/sites-available/default" ]; then
    echo "Updating nginx configuration for CRAFT..."
    
    # Backup current config
    cp /etc/nginx/sites-available/default /etc/nginx/sites-available/default.backup
    
    # Create new config with support for CRAFT and large file uploads
    cat > /etc/nginx/sites-available/default << 'EOF'
server {
    listen 80 default_server;
    listen [::]:80 default_server;

    root /var/www/html;
    index index.html index.htm index.nginx-debian.html;

    server_name _;

    # Increase client max body size for model uploads (up to 1GB)
    client_max_body_size 1024M;
    client_body_timeout 300s;
    client_header_timeout 300s;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Proxy API requests to backend
    location /api {
        proxy_pass http://localhost:8001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # Increase timeouts for large file uploads
        proxy_connect_timeout 300;
        proxy_send_timeout 300;
        proxy_read_timeout 300;
        send_timeout 300;
    }

    # Direct backend routes including CRAFT
    location ~ ^/(upload-image|process-image|load-labels|save-labels|ocr-process|batch-process-images|upload-ground-truth|craft) {
        proxy_pass http://localhost:8001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # Increase timeouts for CRAFT model processing and uploads
        proxy_connect_timeout 600;
        proxy_send_timeout 600;
        proxy_read_timeout 600;
        send_timeout 600;
        
        # Buffer settings for large files
        proxy_buffering off;
        proxy_request_buffering off;
    }
}
EOF
fi

# Test nginx configuration
nginx -t

if [ $? -eq 0 ]; then
    echo "Nginx configuration is valid"
    systemctl restart nginx
    echo "Nginx restarted successfully"
else
    echo "Error: Nginx configuration is invalid"
    echo "Restoring backup configuration..."
    cp /etc/nginx/sites-available/default.backup /etc/nginx/sites-available/default
    systemctl restart nginx
fi

echo "Deployment completed successfully!"
echo ""
echo "=== Deployment Summary ==="
echo "Frontend: http://$HOSTNAME/"
echo "Backend API: http://$HOSTNAME:8001/"
echo "CRAFT Tester: http://$HOSTNAME/craft"
echo ""
echo "=== GPU Status ==="
if command -v nvidia-smi &> /dev/null; then
    nvidia-smi --query-gpu=name,memory.total,memory.used --format=csv,noheader,nounits
    echo "CRAFT will use GPU acceleration"
else
    echo "No GPU detected - CRAFT will use CPU mode"
fi

echo ""
echo "=== Backend Status ==="
if pgrep -f "python3 main.py" > /dev/null; then
    echo "✅ Backend is running (PID: $(pgrep -f 'python3 main.py'))"
else
    echo "❌ Backend is not running"
fi

echo ""
echo "=== CRAFT Service Status ==="
if curl -s http://localhost:8001/craft/status | grep -q "running"; then
    echo "✅ CRAFT service is ready"
else
    echo "❌ CRAFT service may not be ready"
fi

echo ""
echo "=== Log Monitoring ==="
echo "To monitor backend logs: tail -f /tmp/backend.log"
echo "To restart backend: pkill -f 'python3 main.py' && cd /var/www/ocr-labeling/ocr-labeling-backend && source venv/bin/activate && nohup python3 main.py > /tmp/backend.log 2>&1 &"

ENDSSH

echo "Done! Access the website at: http://$SERVER_IP"
echo "CRAFT Tester available at: http://$SERVER_IP/craft"
echo ""
echo "🚀 Your CRAFT OCR system is ready!"