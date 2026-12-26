# Stage 1: Build Java backend and download sqlite-jdbc dependency
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn compile dependency:copy-dependencies -DoutputDirectory=target/lib -q

# Stage 2: Lightweight Java 21 runtime
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/classes ./target/classes
COPY --from=build /app/target/lib ./target/lib
COPY webapp ./webapp
COPY database.db ./database.db

EXPOSE 7000
CMD ["java", "-cp", "target/classes:target/lib/*", "api.ApiServer"]
