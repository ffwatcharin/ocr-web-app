#!/bin/bash

# Server configuration
# Set these in your shell or in a local .deploy.env file (not committed):
#   SERVER_IP=...  SERVER_USER=...  SSH_KEY=...  SERVER_PATH=...
if [ -f .deploy.env ]; then
    source .deploy.env
fi
: "${SERVER_IP:?Set SERVER_IP (e.g. in .deploy.env)}"
: "${SERVER_USER:?Set SERVER_USER (e.g. in .deploy.env)}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_rsa}"
SERVER_PATH="${SERVER_PATH:-/var/www/ocr-labeling}"

echo "Starting deployment..."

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
#npm install
npm run build
cd ..

echo "Uploading files to server..."
rsync -avz --progress --delete \
  -e "ssh -i $SSH_KEY" \
  --exclude 'node_modules/' \
  --exclude '.git/' \
  --exclude '__pycache__/' \
  --exclude 'venv/' \
  ./ $SERVER_USER@$SERVER_IP:$SERVER_PATH/

echo "Setting up on server..."
ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP << 'ENDSSH'

cd /var/www/ocr-labeling

echo "Setting up backend..."
cd ocr-labeling-backend

# Create virtual environment
if [ ! -d "venv" ]; then
    python3 -m venv venv
fi

source venv/bin/activate
pip install -r requirements.txt

# Stop old backend processes
pkill -f "python3 main.py" || true
pkill -f "uvicorn main:app" || true

# Start new backend process
CUDA_VISIBLE_DEVICES="" nohup python3 main.py > /tmp/backend.log 2>&1 &

echo "Setting up frontend..."
cd ../ocr-labeling-frontend
cp -r build/* /var/www/html/

systemctl restart nginx

echo "Deployment completed successfully!"

ENDSSH

echo "Done! Access the website at: http://$SERVER_IP"