FROM node:22-slim
WORKDIR /app
RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*
COPY package.json tsconfig.json ./
RUN npm install
COPY src/ /app/src/
RUN npm install -g typescript
RUN npm run build
USER node
CMD ["node", "dist/routes.js"]
