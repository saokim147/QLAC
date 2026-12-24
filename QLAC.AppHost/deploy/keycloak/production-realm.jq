# Turns the development realm into one that is safe on the public internet. The development file is
# public, so every credential in it is replaced by a placeholder that Keycloak fills in from its
# environment when it imports the realm. An assertion at the end fails the image build if one is missed.
def bff:
  .secret = "${QLAC_BFF_SECRET}"
  | .redirectUris = ["${QLAC_APP_URL}/api/auth/signin-oidc"]
  | .webOrigins = ["${QLAC_APP_URL}"]
  | .attributes["post.logout.redirect.uris"] = "${QLAC_APP_URL}/*";

.sslRequired = "external"
| .registrationAllowed = false
# Password reset needs an SMTP server, which the demo does not have.
| .resetPasswordAllowed = false
| .bruteForceProtected = true
# Password-grant client for local scripts only.
| .clients |= map(select(.clientId != "qlac-api-cli"))
| .clients |= map(
    if .clientId == "qlac-bff" then bff
    elif .clientId == "qlac-admin-api" then .secret = "${QLAC_ADMIN_API_SECRET}"
    else error("Unexpected client \(.clientId): decide how it is secured in production.")
    end)
# Shared account for local tests only.
| .users |= map(select(.username != "qlac.system"))
| .users |= map(
    if has("credentials")
    then .credentials = [{type: "password", value: "${QLAC_DEMO_USER_PASSWORD}", temporary: false}]
    else .
    end)
| if ([.. | strings | select(test("dev-secret|Qlac@123|localhost"))] | length) > 0
  then error("A development credential or URL is still in the production realm.")
  else .
  end
