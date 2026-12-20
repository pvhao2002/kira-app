FROM maven:3.9.8-eclipse-temurin-21 AS build
# Pin the actual JVM independently of the Maven image: patched Amazon Corretto, checksum-verified (same pin as kira-gateway).
ARG TARGETARCH
RUN set -eu; case "${TARGETARCH:-amd64}" in \
      amd64) arch=x64; checksum=2aaa2a9a43143b20ff0b28c8d0da27407b97dc40b160d9a2f60a26965815e948 ;; \
      arm64) arch=aarch64; checksum=55751c47c7e3be3b33af43ccdcf3a6f4814d308390b7400477594d421bd16a53 ;; \
      *) echo "Unsupported JDK architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    curl -fsSL --retry 3 "https://corretto.aws/downloads/resources/21.0.13.1.2/amazon-corretto-21.0.13.1.2-linux-$arch.tar.gz" -o /tmp/jdk.tar.gz; \
    echo "$checksum  /tmp/jdk.tar.gz" | sha256sum -c -; \
    mkdir -p /opt/java/patched; \
    tar -xzf /tmp/jdk.tar.gz --strip-components=1 -C /opt/java/patched; \
    rm /tmp/jdk.tar.gz
ENV JAVA_HOME=/opt/java/patched
ENV PATH="/opt/java/patched/bin:$PATH"
ENV JAVA_TOOL_OPTIONS="-XX:-UseBASE64Intrinsics"
RUN java -version 2>&1 | grep '21.0.13.1'
WORKDIR /workspace
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src src
RUN mvn -B -DskipTests package

FROM ubuntu:24.04
COPY --from=build /opt/java/patched /opt/java/patched
ENV JAVA_HOME=/opt/java/patched
ENV PATH="/opt/java/patched/bin:$PATH"
ENV JAVA_TOOL_OPTIONS="-XX:-UseBASE64Intrinsics"
RUN apt-get update \
    && apt-get install -y --no-install-recommends wget ca-certificates libvips-tools \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 smartlife \
    && mkdir -p /data/media && chown 10001 /data/media  # a new named volume takes this ownership
WORKDIR /app
COPY --from=build /workspace/target/smart-life-api-*.jar app.jar
USER 10001
EXPOSE 8080 8091
HEALTHCHECK --interval=15s --timeout=3s --start-period=60s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8091/actuator/health/readiness | grep -q UP || exit 1
ENTRYPOINT ["java","-XX:MaxRAMPercentage=75","-XX:+ExitOnOutOfMemoryError","-jar","app.jar"]
