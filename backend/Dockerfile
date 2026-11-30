FROM mcr.microsoft.com/dotnet/sdk:10.0-alpine@sha256:0294f285d062afacc8b5f6d7febb0cd4ee879320e5585fa15f2f4ebf1feb9ba7 AS build
WORKDIR /src
COPY .editorconfig .
COPY backend/Directory.Build.props .
COPY backend/src/CoffeeSchedule.Api/*.csproj src/CoffeeSchedule.Api/
COPY backend/src/CoffeeSchedule.Application/*.csproj src/CoffeeSchedule.Application/
COPY backend/src/CoffeeSchedule.Domain/*.csproj src/CoffeeSchedule.Domain/
COPY backend/src/CoffeeSchedule.Infrastructure/*.csproj src/CoffeeSchedule.Infrastructure/
RUN dotnet restore src/CoffeeSchedule.Api --use-current-runtime
COPY backend/src/ src/
RUN dotnet publish src/CoffeeSchedule.Api -c Release --use-current-runtime --no-self-contained --no-restore -p:UseAppHost=false -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine-extra@sha256:637d05adda7e5bd9e5ee940e75ac14da9e3970518de22af748a515a1512b3c77
ARG SOURCE_REVISION=local
LABEL org.opencontainers.image.source="https://github.com/reflexum/coffee-schedule" \
      org.opencontainers.image.revision="$SOURCE_REVISION"
WORKDIR /app
COPY --from=build /out/ .
ENV ASPNETCORE_HTTP_PORTS=8080
USER $APP_UID
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s CMD wget -q -O /dev/null http://127.0.0.1:8080/health/ready || exit 1
ENTRYPOINT ["dotnet", "CoffeeSchedule.Api.dll"]
