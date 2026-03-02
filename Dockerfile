FROM node

ENV MONGO_DB_USERNAME=admin \
    MONGO_DB_PWD=qwerty \
    MONGO_DB_URL=mongodb://mongodb:27017/ \
    MONGO_DB_NAME=admin

RUN mkdir -p node-app

# VOLUME [ "/data" ]

COPY . /node-app

CMD ["node", "/node-app/server.js"]