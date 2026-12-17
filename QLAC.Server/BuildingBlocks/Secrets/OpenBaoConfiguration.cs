using VaultSharp;
using VaultSharp.V1.AuthMethods;
using VaultSharp.V1.AuthMethods.AppRole;
using VaultSharp.V1.AuthMethods.Token;

namespace QLAC.Server.BuildingBlocks.Secrets;

public static class OpenBaoConfigurationExtensions
{
    public static async Task AddOpenBaoSecretsAsync(
        this IConfigurationManager configuration,
        HttpMessageHandler? httpMessageHandler = null)
    {
        var section = configuration.GetSection("OpenBao");
        var address = section["Address"];
        if (string.IsNullOrWhiteSpace(address))
        {
            return;
        }

        IAuthMethodInfo authMethod = (section["Token"], section["RoleId"], section["SecretId"]) switch
        {
            ({ Length: > 0 } token, _, _) => new TokenAuthMethodInfo(token),
            (_, { Length: > 0 } roleId, { Length: > 0 } secretId) => new AppRoleAuthMethodInfo(roleId, secretId),
            _ => throw new InvalidOperationException(
                "OpenBao requires either 'OpenBao:Token' or 'OpenBao:RoleId' + 'OpenBao:SecretId'.")
        };

        var settings = new VaultClientSettings(address, authMethod);
        if (httpMessageHandler is not null)
        {
            settings.MyHttpClientProviderFunc = _ => new HttpClient(httpMessageHandler, disposeHandler: false);
        }

        var client = new VaultClient(settings);
        var secret = await client.V1.Secrets.KeyValue.V2.ReadSecretAsync(
            path: string.IsNullOrWhiteSpace(section["SecretPath"]) ? "qlac/server" : section["SecretPath"],
            mountPoint: string.IsNullOrWhiteSpace(section["MountPoint"]) ? "secret" : section["MountPoint"]);

        var values = secret.Data.Data.ToDictionary(
            kv => kv.Key.Replace("__", ":", StringComparison.Ordinal),
            kv => kv.Value?.ToString());

        configuration.AddInMemoryCollection(values);
    }
}
