using System.Text.RegularExpressions;
using FluentValidation;

namespace QLAC.Server.Modules.Identity.Endpoints;

public sealed record LoginRequest(
    string Username,
    string Password);

public sealed class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Username)
            .Must(v => !string.IsNullOrWhiteSpace(v))
            .WithMessage("Vui lòng nhập tên đăng nhập hoặc email.")
            .MaximumLength(254)
            .WithMessage("Tên đăng nhập tối đa 254 ký tự.");

        RuleFor(x => x.Password)
            .NotEmpty()
            .WithMessage("Vui lòng nhập mật khẩu.")
            .MaximumLength(256)
            .WithMessage("Mật khẩu tối đa 256 ký tự.");
    }
}

public sealed record RegisterRequest(
    string FirstName,
    string LastName,
    string Email,
    string Username,
    string Password,
    string ConfirmPassword);

public sealed partial class RegisterRequestValidator : AbstractValidator<RegisterRequest>
{
    public RegisterRequestValidator()
    {
        RuleFor(x => x.FirstName)
            .Must(v => !string.IsNullOrWhiteSpace(v))
            .WithMessage("Vui lòng nhập tên.")
            .MaximumLength(100)
            .WithMessage("Tên tối đa 100 ký tự.");

        RuleFor(x => x.LastName)
            .Must(v => !string.IsNullOrWhiteSpace(v))
            .WithMessage("Vui lòng nhập họ và tên đệm.")
            .MaximumLength(100)
            .WithMessage("Họ và tên đệm tối đa 100 ký tự.");

        RuleFor(x => x.Email)
            .Must(v => !string.IsNullOrWhiteSpace(v))
            .WithMessage("Vui lòng nhập email.")
            .MaximumLength(254)
            .WithMessage("Email tối đa 254 ký tự.")
            .EmailAddress()
            .When(x => !string.IsNullOrWhiteSpace(x.Email))
            .WithMessage("Địa chỉ email không hợp lệ.");

        RuleFor(x => x.Username)
            .Must(v => !string.IsNullOrWhiteSpace(v))
            .WithMessage("Vui lòng nhập tên đăng nhập.")
            .Must(v => v is not null && v.Trim().Length is >= 3 and <= 64)
            .When(x => !string.IsNullOrWhiteSpace(x.Username))
            .WithMessage("Tên đăng nhập phải từ 3 đến 64 ký tự.")
            .Must(v => v is not null && UsernamePattern().IsMatch(v.Trim()))
            .When(x => !string.IsNullOrWhiteSpace(x.Username) && x.Username.Trim().Length is >= 3 and <= 64)
            .WithMessage("Tên đăng nhập chỉ được chứa chữ cái, chữ số và các ký tự '.', '_', '-'.");

        RuleFor(x => x.Password)
            .NotEmpty()
            .WithMessage("Vui lòng nhập mật khẩu.")
            .MinimumLength(8)
            .WithMessage("Mật khẩu phải có ít nhất 8 ký tự.")
            .MaximumLength(256)
            .WithMessage("Mật khẩu tối đa 256 ký tự.");

        RuleFor(x => x.ConfirmPassword)
            .NotEmpty()
            .WithMessage("Vui lòng xác nhận mật khẩu.")
            .Equal(x => x.Password)
            .When(x => !string.IsNullOrEmpty(x.ConfirmPassword))
            .WithMessage("Mật khẩu xác nhận không khớp.");
    }

    [GeneratedRegex(@"^[a-zA-Z0-9._-]+$", RegexOptions.CultureInvariant)]
    private static partial Regex UsernamePattern();
}
