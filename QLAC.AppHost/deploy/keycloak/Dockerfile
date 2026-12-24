# Keycloak with the QLAC login theme and the production realm baked in.
# Build context: QLAC.AppHost/
FROM docker.io/library/alpine:3.23 AS realm
RUN apk add --no-cache jq
COPY keycloak/realms/qlac-realm.json /dev-realm.json
COPY deploy/keycloak/production-realm.jq /
RUN jq -f /production-realm.jq /dev-realm.json > /qlac-realm.json

FROM quay.io/keycloak/keycloak:26.8 AS build
ENV KC_DB=postgres
ENV KC_HEALTH_ENABLED=true
COPY --chown=keycloak:keycloak keycloak/providers/ /opt/keycloak/providers/
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8
COPY --from=build /opt/keycloak/ /opt/keycloak/
COPY --from=realm --chown=keycloak:keycloak /qlac-realm.json /opt/keycloak/data/import/qlac-realm.json
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
CMD ["start", "--optimized", "--import-realm"]
