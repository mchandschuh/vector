# Vector local development database: PostgreSQL 17 with Apache AGE and pgvector.
# AGE 1.6.0 supports PostgreSQL through 17; pgvector v0.8.2 is built against the
# same pg_config so extension binaries cannot drift from the server major version.
FROM postgres:17-bookworm AS build

ARG AGE_REF=release/PG17/1.6.0
ARG PGVECTOR_REF=v0.8.2

RUN apt-get update \
  && apt-get install -y --no-install-recommends bison build-essential ca-certificates flex git postgresql-server-dev-17 \
  && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 --branch "${AGE_REF}" https://github.com/apache/age.git /tmp/age \
  && make -C /tmp/age \
  && make -C /tmp/age install \
  && git clone --depth 1 --branch "${PGVECTOR_REF}" https://github.com/pgvector/pgvector.git /tmp/pgvector \
  && make -C /tmp/pgvector OPTFLAGS= \
  && make -C /tmp/pgvector install

FROM postgres:17-bookworm

COPY --from=build /usr/lib/postgresql/17/lib/age.so /usr/lib/postgresql/17/lib/age.so
COPY --from=build /usr/lib/postgresql/17/lib/vector.so /usr/lib/postgresql/17/lib/vector.so
COPY --from=build /usr/share/postgresql/17/extension/age--1.6.0.sql /usr/share/postgresql/17/extension/
COPY --from=build /usr/share/postgresql/17/extension/age.control /usr/share/postgresql/17/extension/
COPY --from=build /usr/share/postgresql/17/extension/vector--*.sql /usr/share/postgresql/17/extension/
COPY --from=build /usr/share/postgresql/17/extension/vector.control /usr/share/postgresql/17/extension/
