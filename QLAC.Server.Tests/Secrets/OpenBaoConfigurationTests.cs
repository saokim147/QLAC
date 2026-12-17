using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using QLAC.Server.BuildingBlocks.Secrets;
using Xunit;

namespace QLAC.Server.Tests.Secrets;

public sealed class OpenBaoConfigurationTests
{
    [Fact]
    public async Task AddOpenBaoSecretsAsync_does_nothing_when_address_is_missing()
    {
        var config = new ConfigurationManager();
        config.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Storage:AccessKey"] = "fallback-user"
        });

        await config.AddOpenBaoSecretsAsync();

        Assert.Equal("fallback-user", config["Storage:AccessKey"]);
    }

    [Fact]
    public async Task Token_auth_loads_kv_v2_secrets_and_normalizes_double_underscores()
    {
        var handler = new StubHttpMessageHandler(req =>
        {
            Assert.Equal(HttpMethod.Get, req.Method);
            Assert.Equal("/v1/secret/data/qlac/server", req.RequestUri?.AbsolutePath);
            Assert.Equal("Bearer", req.Headers.Authorization?.Scheme);
            Assert.Equal("dev-token", req.Headers.Authorization?.Parameter);

            return JsonResponse(HttpStatusCode.OK, new
            {
                data = new
                {
                    data = new Dictionary<string, string>
                    {
                        ["Storage:AccessKey"] = "bao-minio-user",
                        ["Storage__SecretKey"] = "bao-minio-pass"
                    }
                }
            });
        });

        var config = new ConfigurationManager();
        config.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["OpenBao:Address"] = "http://openbao.local:8200",
            ["OpenBao:Token"] = "dev-token",
            ["OpenBao:MountPoint"] = "secret",
            ["OpenBao:SecretPath"] = "qlac/server"
        });

        await config.AddOpenBaoSecretsAsync(handler);

        Assert.Equal("bao-minio-user", config["Storage:AccessKey"]);
        Assert.Equal("bao-minio-pass", config["Storage:SecretKey"]);
    }

    [Fact]
    public async Task Approle_auth_exchanges_credentials_for_token_and_loads_secrets()
    {
        var calls = new List<string>();
        var handler = new StubHttpMessageHandler(req =>
        {
            var path = req.RequestUri?.AbsolutePath ?? string.Empty;
            calls.Add($"{req.Method} {path}");

            if (path == "/v1/auth/approle/login")
            {
                return JsonResponse(HttpStatusCode.OK, new
                {
                    auth = new { client_token = "approle-client-token" }
                });
            }

            Assert.Equal("Bearer", req.Headers.Authorization?.Scheme);
            Assert.Equal("approle-client-token", req.Headers.Authorization?.Parameter);
            return JsonResponse(HttpStatusCode.OK, new
            {
                data = new
                {
                    data = new Dictionary<string, string>
                    {
                        ["Storage:SecretKey"] = "prod-secret"
                    }
                }
            });
        });

        var config = new ConfigurationManager();
        config.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["OpenBao:Address"] = "http://openbao.local:8200",
            ["OpenBao:RoleId"] = "my-role-id",
            ["OpenBao:SecretId"] = "my-secret-id"
        });

        await config.AddOpenBaoSecretsAsync(handler);

        Assert.Equal(["POST /v1/auth/approle/login", "GET /v1/secret/data/qlac/server"], calls);
        Assert.Equal("prod-secret", config["Storage:SecretKey"]);
    }

    [Fact]
    public async Task Missing_auth_credentials_throws_invalid_operation_exception()
    {
        var config = new ConfigurationManager();
        config.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["OpenBao:Address"] = "http://openbao.local:8200"
        });

        await Assert.ThrowsAsync<InvalidOperationException>(() => config.AddOpenBaoSecretsAsync());
    }

    private static HttpResponseMessage JsonResponse(HttpStatusCode statusCode, object payload) =>
        new(statusCode)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json")
        };

    private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> handler)
        : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken) =>
            Task.FromResult(handler(request));
    }
}
