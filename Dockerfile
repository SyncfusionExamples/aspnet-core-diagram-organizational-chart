# Linux container image (Azure App Service for Containers, Cloud Run, or any Linux host).
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY ASP-Core-sample.csproj ./
RUN dotnet restore ASP-Core-sample.csproj
COPY . ./
RUN dotnet publish ASP-Core-sample.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
COPY --from=build /app/publish ./
# TLS terminates at Cloudflare / the load balancer; the container listens on plain HTTP.
ENV ASPNETCORE_HTTP_PORTS=8080 \
    ASPNETCORE_ENVIRONMENT=Production
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "ASP-Core-sample.dll"]
